import fs from "node:fs/promises";

export interface RawUsage {
  input?: number;
  output?: number;
  cacheRead?: number;
  cacheWrite?: number;
  cost?: { total?: number };
}

export type ContentBlock =
  | { type: "text"; text?: string }
  | { type: "image" }
  | { type: "toolCall"; id?: string; name: string; arguments?: unknown };

export type MessageContent = string | ContentBlock[];

export type RawMessage =
  | { role: "user"; content?: MessageContent }
  | {
      role: "assistant";
      content?: MessageContent;
      model?: string;
      provider?: string;
      usage?: RawUsage;
      stopReason?: string;
      errorMessage?: string;
    }
  | { role: "toolResult"; toolCallId?: string; isError?: boolean; usage?: RawUsage; details?: SubagentDetails }
  | { role: "bashExecution"; command?: string; output?: unknown }
  | { role: "custom"; display?: boolean; customType?: string; content?: MessageContent };

export interface SubagentResult {
  model?: string;
  sessionFile?: string;
  usage?: Omit<RawUsage, "cost"> & { cost?: number; turns?: number };
}

/** `completions` come from subagent wait calls. */
export interface SubagentDetails {
  results?: SubagentResult[];
  completions?: { results?: SubagentResult[] }[];
}

interface BaseEntry {
  id?: string;
  parentId?: string;
  timestamp?: string;
}

export interface SessionHeaderEntry extends BaseEntry {
  type: "session";
  cwd?: string;
  parentSession?: string;
}

export type SessionEntry =
  | SessionHeaderEntry
  | (BaseEntry & { type: "session_info"; name?: string })
  | (BaseEntry & { type: "usage"; usage?: RawUsage })
  | (BaseEntry & { type: "compaction"; tokensBefore?: number; summary?: string; usage?: RawUsage })
  | (BaseEntry & { type: "branch_summary"; summary?: string; usage?: RawUsage })
  | (BaseEntry & { type: "model_change"; provider?: string; modelId?: string })
  | (BaseEntry & { type: "thinking_level_change"; thinkingLevel?: string })
  | (BaseEntry & { type: "custom_message"; display?: boolean; customType?: string; content?: MessageContent })
  | (BaseEntry & { type: "message"; message?: RawMessage });

const IGNORED_SUMMARY_TYPES = new Set([
  "model_change",
  "thinking_level_change",
  "custom",
  "custom_message",
  "context_edit",
]);
const IGNORED_SUMMARY_ROLES = new Set(["system", "bashExecution", "custom"]);

export function parseLines(text: string): SessionEntry[] {
  const entries: SessionEntry[] = [];
  for (const line of text.split("\n")) {
    if (!line) continue;
    try {
      entries.push(JSON.parse(line) as SessionEntry);
    } catch {
      // An active session can end with a partially written line.
    }
  }
  return entries;
}

function shouldParseForSummary(line: string): boolean {
  const typePrefix = '{"type":"';
  if (!line.startsWith(typePrefix)) return true;

  const typeEnd = line.indexOf('"', typePrefix.length);
  if (typeEnd === -1) return true;

  const entryType = line.slice(typePrefix.length, typeEnd);
  if (IGNORED_SUMMARY_TYPES.has(entryType)) return false;
  if (entryType === "compaction" || entryType === "branch_summary") {
    return line.includes('"usage"');
  }

  if (entryType === "message") {
    const roleMarker = '"message":{"role":"';
    const roleStart = line.indexOf(roleMarker, typeEnd);
    if (roleStart !== -1 && roleStart < 200) {
      const valueStart = roleStart + roleMarker.length;
      const valueEnd = line.indexOf('"', valueStart);
      if (valueEnd !== -1) {
        const role = line.slice(valueStart, valueEnd);
        if (role === "toolResult") return line.includes('"usage"');
        if (IGNORED_SUMMARY_ROLES.has(role)) return false;
      }
    }
  }

  return true;
}

export function parseSummaryLines(text: string): SessionEntry[] {
  const entries: SessionEntry[] = [];
  let start = 0;

  while (start < text.length) {
    let end = text.indexOf("\n", start);
    if (end === -1) end = text.length;

    if (end > start) {
      const line = text.slice(start, end);
      if (shouldParseForSummary(line)) {
        try {
          entries.push(JSON.parse(line) as SessionEntry);
        } catch {
          // An active session can end with a partially written line.
        }
      }
    }

    start = end + 1;
  }

  return entries;
}

export async function readFirstLine(filePath: string): Promise<SessionEntry | undefined> {
  const handle = await fs.open(filePath, "r");
  try {
    const buffer = Buffer.alloc(4096);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    const firstLine = buffer.subarray(0, bytesRead).toString("utf8").split("\n")[0];
    return JSON.parse(firstLine) as SessionEntry;
  } catch {
    return undefined;
  } finally {
    await handle.close();
  }
}

export function extractText(content: MessageContent | undefined): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((block): block is { type: "text"; text: string } => block?.type === "text" && typeof block.text === "string")
    .map((block) => block.text)
    .join("\n\n");
}

export function extractCost(usage: RawUsage | undefined): number {
  const total = usage?.cost?.total;
  return typeof total === "number" && Number.isFinite(total) ? total : 0;
}

export function entryTimestamp(entry: SessionEntry | undefined): number {
  if (!entry?.timestamp) return 0;
  const parsed = Date.parse(entry.timestamp);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function shortModelName(model: string): string {
  return model.split("/").pop() ?? model;
}
