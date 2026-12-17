export interface FolderInfo {
  id: string;
  path: string;
  label: string;
  sessionCount: number;
  lastModified: number;
}

export interface SessionSummary {
  /** Path relative to the sessions root. */
  file: string;
  name?: string;
  title: string;
  created: number;
  modified: number;
  size: number;
  cost: number;
  /** Cost of subagent runs, not included in `cost`. */
  subagentCost: number;
  /** Excludes subagents and entries a fork copied from its parent. */
  usage: ModelTotals[];
  subagentRuns: SubagentRun[];
  models: string[];
  userMessages: number;
  assistantMessages: number;
  toolCalls: number;
  isSubagent: boolean;
  parentSession?: string;
}

/** A live change to a folder's sessions, keyed by `SessionSummary.file`. */
export interface SessionsUpdate {
  updated: SessionSummary[];
  removed: string[];
}

export interface ModelTotals {
  provider: string;
  model: string;
  cost: number;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  messages: number;
}

export interface SubagentRun extends ModelTotals {
  /** Relative to the sessions root, like `SessionSummary.file`. */
  sessionFile?: string;
}

/** A session, or a subagent run without a session file. */
export interface UsageRecord {
  created: number;
  subagent: boolean;
  models: ModelTotals[];
}

export type ModelAliases = Record<string, string>;

export interface UsageResponse {
  records: UsageRecord[];
  modelAliases: ModelAliases;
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
  | { kind: "note"; id: string; ts: number; label: string; text: string; tone?: "warn"; minor?: boolean }
  | {
      kind: "marker";
      id: string;
      ts: number;
      event: "model" | "compaction";
      label: string;
      value: string;
      title?: string;
      /** Expandable details, e.g. the compaction summary. */
      body?: string;
    };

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
}
