import type { Block, Item, ModelUsage, Tokens, ToolCallInfo } from "../shared/types.ts";
import {
  entryTimestamp,
  extractCost,
  extractText,
  shortModelName,
  type RawMessage,
  type SessionEntry,
} from "./jsonl.ts";

type AssistantItem = Extract<Item, { kind: "assistant" }>;
type AssistantMessage = Extract<RawMessage, { role: "assistant" }>;

const ARG_PREVIEW_KEYS = [
  "command",
  "code",
  "path",
  "file_path",
  "pattern",
  "query",
  "url",
  "task",
  "action",
] as const;

function summarizeToolArgs(args: unknown): string {
  if (!args || typeof args !== "object") return "";
  const record = args as Record<string, unknown>;
  let preview: unknown;
  for (const key of ARG_PREVIEW_KEYS) {
    if (record[key] !== undefined) {
      preview = record[key];
      break;
    }
  }
  const text = typeof preview === "string" ? preview : JSON.stringify(args);
  const firstLine = text.split("\n").find((line) => line.trim()) ?? "";
  return firstLine.length > 160 ? firstLine.slice(0, 160) + "…" : firstLine;
}

function appendAssistantBlocks(
  turn: AssistantItem,
  message: AssistantMessage,
  callsById: Map<string, ToolCallInfo>,
): void {
  if (!Array.isArray(message.content)) return;

  for (const block of message.content) {
    if (block?.type === "text" && typeof block.text === "string" && block.text.trim()) {
      turn.blocks.push({ type: "text", text: block.text });
    } else if (block?.type === "toolCall") {
      const info: ToolCallInfo = { name: block.name, summary: summarizeToolArgs(block.arguments) };
      if (block.id) callsById.set(block.id, info);

      const lastBlock = turn.blocks.at(-1);
      if (lastBlock?.type === "tools") {
        lastBlock.calls.push(info);
      } else {
        turn.blocks.push({ type: "tools", calls: [info] } satisfies Block);
      }
    }
  }
}

export function activePath(entries: SessionEntry[]): { path: SessionEntry[]; branches: number } {
  const byId = new Map<string, SessionEntry>();
  const childCount = new Map<string, number>();

  for (const entry of entries) {
    if (entry.type === "session" || !entry.id) continue;
    byId.set(entry.id, entry);
    if (entry.parentId) {
      childCount.set(entry.parentId, (childCount.get(entry.parentId) ?? 0) + 1);
    }
  }

  const branches = [...childCount.values()].filter((count) => count > 1).length;

  let leaf: SessionEntry | undefined;
  for (let i = entries.length - 1; i >= 0; i--) {
    if (entries[i].type !== "session" && entries[i].id) {
      leaf = entries[i];
      break;
    }
  }

  const pathEntries: SessionEntry[] = [];
  const seen = new Set<string>();
  while (leaf?.id && !seen.has(leaf.id)) {
    seen.add(leaf.id);
    pathEntries.push(leaf);
    leaf = leaf.parentId ? byId.get(leaf.parentId) : undefined;
  }

  return { path: pathEntries.reverse(), branches };
}

export function buildItems(pathEntries: SessionEntry[]): Item[] {
  const items: Item[] = [];
  let currentTurn: AssistantItem | undefined;
  let turnStart = 0;
  const callsById = new Map<string, ToolCallInfo>();
  let seenMessage = false;
  let lastModel: string | undefined;

  const pushNote = (
    entry: SessionEntry,
    label: string,
    text: string,
    opts: { tone?: "warn"; minor?: boolean } = {},
  ) => {
    currentTurn = undefined;
    items.push({ kind: "note", id: entry.id ?? "", ts: entryTimestamp(entry), label, text, ...opts });
  };

  for (const entry of pathEntries) {
    const id = entry.id ?? "";
    const timestamp = entryTimestamp(entry);

    switch (entry.type) {
      case "message": {
        const message = entry.message;
        if (!message) break;

        if (message.role === "user") {
          seenMessage = true;
          currentTurn = undefined;
          const images = Array.isArray(message.content)
            ? message.content.filter((block) => block?.type === "image").length
            : 0;
          items.push({ kind: "user", id, ts: timestamp, text: extractText(message.content), images });
          turnStart = timestamp;
        } else if (message.role === "assistant") {
          seenMessage = true;
          if (!currentTurn) {
            currentTurn = { kind: "assistant", id, ts: timestamp, blocks: [], models: [], cost: 0 };
            items.push(currentTurn);
            if (!turnStart) turnStart = timestamp;
          }

          lastModel = `${message.provider}/${message.model}`;
          const model = shortModelName(message.model ?? "unknown");
          if (!currentTurn.models.includes(model)) currentTurn.models.push(model);
          currentTurn.cost += extractCost(message.usage);
          currentTurn.durationMs = Math.max(0, timestamp - turnStart);

          if (message.errorMessage && (message.stopReason === "error" || message.stopReason === "aborted")) {
            currentTurn.error = message.errorMessage;
          } else if (message.stopReason === "aborted") {
            currentTurn.error = "Aborted";
          }

          appendAssistantBlocks(currentTurn, message, callsById);
        } else if (message.role === "toolResult") {
          const info = message.toolCallId ? callsById.get(message.toolCallId) : undefined;
          if (info && message.isError) info.isError = true;
        } else if (message.role === "bashExecution") {
          const output = message.output ? "\n" + String(message.output).slice(0, 4000) : "";
          pushNote(entry, "Shell", `$ ${message.command}${output}`);
        } else if (message.role === "custom" && message.display) {
          pushNote(entry, message.customType ?? "Extension", extractText(message.content), { minor: true });
        }
        break;
      }

      case "custom_message":
        if (entry.display) {
          pushNote(entry, entry.customType ?? "Extension", extractText(entry.content), { minor: true });
        }
        break;

      case "compaction":
        currentTurn = undefined;
        items.push({
          kind: "marker",
          id,
          ts: timestamp,
          event: "compaction",
          label: "Context compacted",
          value: `${Math.round((entry.tokensBefore ?? 0) / 1000)}k tokens`,
          body: entry.summary ?? "",
        });
        break;

      case "branch_summary":
        pushNote(entry, "Branch summary", entry.summary ?? "", { tone: "warn" });
        break;

      case "model_change": {
        if (!seenMessage) break;
        currentTurn = undefined;
        const lastItem = items.at(-1);
        if (lastItem?.kind === "marker" && lastItem.event === "model") items.pop();

        const modelKey = `${entry.provider}/${entry.modelId}`;
        if (modelKey === lastModel) break;

        items.push({
          kind: "marker",
          id,
          ts: timestamp,
          event: "model",
          label: "Switched to",
          value: shortModelName(entry.modelId ?? "unknown"),
          title: modelKey,
        });
        break;
      }
    }
  }

  return items;
}

export function collectSessionMetrics(entries: SessionEntry[]): {
  tokens: Tokens;
  modelUsage: ModelUsage[];
  thinkingLevels: string[];
} {
  const tokens: Tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  const usageByModel = new Map<string, ModelUsage>();
  const thinkingLevels = new Set<string>();
  const headerTime = entryTimestamp(entries.find((entry) => entry.type === "session"));

  for (const entry of entries) {
    if (entry.type === "thinking_level_change" && entry.thinkingLevel) {
      thinkingLevels.add(entry.thinkingLevel);
    }
    if (entry.type !== "message" || entry.message?.role !== "assistant") continue;
    // Skip messages a fork copied from its parent.
    const timestamp = entryTimestamp(entry);
    if (timestamp > 0 && timestamp < headerTime) continue;

    const message = entry.message;
    const usage = message.usage ?? {};
    tokens.input += usage.input ?? 0;
    tokens.output += usage.output ?? 0;
    tokens.cacheRead += usage.cacheRead ?? 0;
    tokens.cacheWrite += usage.cacheWrite ?? 0;

    const provider = message.provider ?? "";
    const key = `${provider}/${message.model}`;
    const existing = usageByModel.get(key) ?? {
      model: shortModelName(message.model ?? "unknown"),
      provider,
      messages: 0,
      cost: 0,
    };
    existing.messages++;
    existing.cost += extractCost(usage);
    usageByModel.set(key, existing);
  }

  return {
    tokens,
    modelUsage: [...usageByModel.values()].sort((a, b) => b.cost - a.cost),
    thinkingLevels: [...thinkingLevels],
  };
}
