import path from "node:path";
import type { SessionSummary } from "../shared/types.ts";
import {
  entryTimestamp,
  extractCost,
  extractText,
  shortModelName,
  type SessionEntry,
  type SessionHeaderEntry,
} from "./jsonl.ts";

function resolveParentSession(
  relPath: string,
  header: SessionHeaderEntry | undefined,
): { parentSession?: string; isNested: boolean } {
  const segments = relPath.split(path.sep);
  const isNested = segments.length > 2;
  if (isNested) {
    return { parentSession: path.join(segments[0], segments[1] + ".jsonl"), isNested };
  }
  if (typeof header?.parentSession === "string") {
    return { parentSession: path.join(segments[0], path.basename(header.parentSession)), isNested };
  }
  return { isNested };
}

function buildTitle(name: string | undefined, firstUserMessage: string, isSubagent: boolean): string {
  if (!isSubagent && name) return name;
  const firstLine = firstUserMessage.replace(/\s+/g, " ").slice(0, 240);
  return firstLine || name || "(empty session)";
}

export function summarizeSession(
  relPath: string,
  entries: SessionEntry[],
  stat: { mtimeMs: number; size: number },
): SessionSummary {
  const header = entries.find((entry): entry is SessionHeaderEntry => entry.type === "session");
  let name: string | undefined;
  let firstUserMessage = "";
  let cost = 0;
  let nestedCost = 0;
  let userMessages = 0;
  let assistantMessages = 0;
  let toolCalls = 0;
  const modelCounts = new Map<string, number>();

  for (const entry of entries) {
    if (entry.type === "session_info" && typeof entry.name === "string") {
      name = entry.name || undefined;
    } else if (entry.type === "usage") {
      cost += extractCost(entry.usage);
    } else if ((entry.type === "compaction" || entry.type === "branch_summary") && entry.usage) {
      cost += extractCost(entry.usage);
    } else if (entry.type === "message" && entry.message) {
      const message = entry.message;
      if (message.role === "user") {
        userMessages++;
        if (!firstUserMessage) {
          firstUserMessage = extractText(message.content).trim();
        }
      } else if (message.role === "assistant") {
        assistantMessages++;
        cost += extractCost(message.usage);
        const model = shortModelName(message.model ?? "unknown");
        modelCounts.set(model, (modelCounts.get(model) ?? 0) + 1);
        if (Array.isArray(message.content)) {
          toolCalls += message.content.filter((block) => block?.type === "toolCall").length;
        }
      } else if (message.role === "toolResult" && message.usage) {
        nestedCost += extractCost(message.usage);
      }
    }
  }

  const { parentSession, isNested } = resolveParentSession(relPath, header);
  const isSubagent = isNested || (name?.startsWith("subagent-") ?? false);
  const models = [...modelCounts.entries()].sort((a, b) => b[1] - a[1]).map(([model]) => model);

  return {
    file: relPath,
    name,
    title: buildTitle(name, firstUserMessage, isSubagent),
    created: entryTimestamp(header) || stat.mtimeMs,
    modified: stat.mtimeMs,
    size: stat.size,
    cost,
    subagentCost: nestedCost,
    models,
    userMessages,
    assistantMessages,
    toolCalls,
    isSubagent,
    parentSession,
  };
}

export function attachSubagentCosts(summaries: SessionSummary[]): SessionSummary[] {
  const knownFiles = new Set(summaries.map((summary) => summary.file));
  const childCostByParent = new Map<string, number>();

  for (const summary of summaries) {
    if (summary.parentSession) {
      const prev = childCostByParent.get(summary.parentSession) ?? 0;
      childCostByParent.set(summary.parentSession, prev + summary.cost);
    }
  }

  return summaries
    .map((summary) => ({
      ...summary,
      parentSession: summary.parentSession && knownFiles.has(summary.parentSession) ? summary.parentSession : undefined,
      subagentCost: Math.max(childCostByParent.get(summary.file) ?? 0, summary.subagentCost),
    }))
    .sort((a, b) => b.modified - a.modified);
}
