export interface FolderInfo {
  id: string;
  path: string;
  label: string;
  sessionCount: number;
  lastModified: number;
}

export interface SessionSummary {
  /** Path relative to the sessions root, used as the session id in the UI. */
  file: string;
  id: string;
  name?: string;
  title: string;
  created: number;
  modified: number;
  size: number;
  /** Cost of this session's own model calls. */
  cost: number;
  /** Cost reported by tools for nested model work (e.g. subagents). */
  nestedCost: number;
  models: string[];
  userMessages: number;
  assistantMessages: number;
  toolCalls: number;
  isSubagent: boolean;
  parentSession?: string;
}

export interface ToolCallInfo {
  name: string;
  summary: string;
  isError?: boolean;
}

export type Block = { type: "text"; text: string } | { type: "tools"; calls: ToolCallInfo[] };

export type Item =
  | { kind: "user"; id: string; ts: number; text: string; images: number }
  | {
      kind: "assistant";
      id: string;
      ts: number;
      blocks: Block[];
      models: string[];
      cost: number;
      durationMs?: number;
      error?: string;
    }
  | { kind: "note"; id: string; ts: number; label: string; text: string; tone?: "warn"; minor?: boolean };

export interface ModelUsage {
  model: string;
  provider: string;
  messages: number;
  cost: number;
}

export interface Tokens {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export interface SessionDetail {
  summary: SessionSummary;
  absPath: string;
  cwd: string;
  durationMs: number;
  tokens: Tokens;
  modelUsage: ModelUsage[];
  thinkingLevels: string[];
  branches: number;
  items: Item[];
  parent?: { file: string; title: string };
  children: SessionSummary[];
}
