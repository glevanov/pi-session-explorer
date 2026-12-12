import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type {
  Block,
  FolderInfo,
  Item,
  ModelUsage,
  SessionDetail,
  SessionSummary,
  Tokens,
  ToolCallInfo,
} from "../shared/types.ts";
import { prettyPath } from "../shared/paths.ts";

type Entry = Record<string, any>;

export const SESSIONS_ROOT = path.resolve(
  process.env.PI_CODING_AGENT_SESSION_DIR ??
    path.join(process.env.PI_CODING_AGENT_DIR ?? path.join(os.homedir(), ".pi", "agent"), "sessions"),
);

const SKIP_DIRS = new Set(["subagent-artifacts"]);
const CACHE_VERSION = 1;
const CACHE_FILE = path.join(
  process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache"),
  "pi-session-explorer",
  "summaries.json",
);
const IGNORED_SUMMARY_TYPES = new Set(["model_change", "thinking_level_change", "custom", "custom_message", "context_edit"]);
const IGNORED_SUMMARY_ROLES = new Set(["system", "bashExecution", "custom"]);

function resolveInRoot(rel: string): string {
  const abs = path.resolve(SESSIONS_ROOT, rel);
  if (!abs.startsWith(SESSIONS_ROOT + path.sep)) throw new Error("Invalid path");
  return abs;
}

function parseLines(text: string): Entry[] {
  const out: Entry[] = [];
  for (const line of text.split("\n")) {
    if (!line) continue;
    try {
      out.push(JSON.parse(line));
    } catch {
      // An active session can end with a partially written line.
    }
  }
  return out;
}

function shouldParseForSummary(line: string): boolean {
  if (!line.startsWith('{"type":"')) return true;
  const typeEnd = line.indexOf('"', 9);
  if (typeEnd === -1) return true;
  const type = line.slice(9, typeEnd);
  if (IGNORED_SUMMARY_TYPES.has(type)) return false;
  if (type === "compaction" || type === "branch_summary") return line.includes('"usage"');
  if (type === "message") {
    const marker = '"message":{"role":"';
    const roleStart = line.indexOf(marker, typeEnd);
    if (roleStart !== -1 && roleStart < 200) {
      const valStart = roleStart + marker.length;
      const valEnd = line.indexOf('"', valStart);
      if (valEnd !== -1) {
        const role = line.slice(valStart, valEnd);
        if (role === "toolResult") return line.includes('"usage"');
        if (IGNORED_SUMMARY_ROLES.has(role)) return false;
      }
    }
  }
  return true;
}

function parseSummaryLines(text: string): Entry[] {
  const out: Entry[] = [];
  let start = 0;
  while (start < text.length) {
    let end = text.indexOf("\n", start);
    if (end === -1) end = text.length;
    if (end > start) {
      const line = text.slice(start, end);
      if (shouldParseForSummary(line)) {
        try {
          out.push(JSON.parse(line));
        } catch {
          // An active session can end with a partially written line.
        }
      }
    }
    start = end + 1;
  }
  return out;
}

function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((c) => c?.type === "text" && typeof c.text === "string")
    .map((c) => c.text)
    .join("\n\n");
}

function costOf(usage: any): number {
  const c = usage?.cost?.total;
  return typeof c === "number" && Number.isFinite(c) ? c : 0;
}

function decodeFolderName(name: string): string {
  return "/" + name.replace(/^--/, "").replace(/--$/, "").replaceAll("-", "/");
}

function ts(entry: Entry | undefined): number {
  if (!entry) return 0;
  const t = Date.parse(entry.timestamp);
  return Number.isNaN(t) ? 0 : t;
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const idx = i++;
        out[idx] = await fn(items[idx]);
      }
    }),
  );
  return out;
}

async function listSessionFiles(folderAbs: string): Promise<string[]> {
  const out: string[] = [];
  async function walk(dir: string, depth: number) {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    const subdirs: Promise<void>[] = [];
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (depth < 4 && !SKIP_DIRS.has(e.name)) subdirs.push(walk(p, depth + 1));
      } else if (e.isFile() && e.name.endsWith(".jsonl")) {
        out.push(p);
      }
    }
    if (subdirs.length > 0) await Promise.all(subdirs);
  }
  await walk(folderAbs, 0);
  return out;
}

async function readFirstLine(file: string): Promise<Entry | undefined> {
  const fh = await fs.open(file, "r");
  try {
    const buf = Buffer.alloc(4096);
    const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
    const line = buf.subarray(0, bytesRead).toString("utf8").split("\n")[0];
    return JSON.parse(line);
  } catch {
    return undefined;
  } finally {
    await fh.close();
  }
}

export async function listFolders(): Promise<FolderInfo[]> {
  const dirs = (await fs.readdir(SESSIONS_ROOT, { withFileTypes: true })).filter((d) => d.isDirectory());
  const folders = await Promise.all(
    dirs.map(async (d): Promise<FolderInfo | undefined> => {
      const abs = path.join(SESSIONS_ROOT, d.name);
      const files = (await fs.readdir(abs)).filter((f) => f.endsWith(".jsonl"));
      if (files.length === 0) return undefined;
      const stats = await Promise.all(files.map((f) => fs.stat(path.join(abs, f))));
      let newest = 0;
      for (let i = 1; i < stats.length; i++) if (stats[i].mtimeMs > stats[newest].mtimeMs) newest = i;
      const header = await readFirstLine(path.join(abs, files[newest]));
      const cwd = typeof header?.cwd === "string" ? header.cwd : decodeFolderName(d.name);
      return {
        id: d.name,
        path: cwd,
        label: prettyPath(cwd),
        sessionCount: files.length,
        lastModified: stats[newest].mtimeMs,
      };
    }),
  );
  return folders.filter((f): f is FolderInfo => !!f).sort((a, b) => b.lastModified - a.lastModified);
}

interface CachedSummary {
  key: string;
  summary: SessionSummary;
}

const summaryCache = new Map<string, CachedSummary>();
let cacheLoadPromise: Promise<void> | undefined;
let cacheSaveChain: Promise<void> = Promise.resolve();
let saveSeq = 0;

function loadCache(): Promise<void> {
  if (!cacheLoadPromise) {
    cacheLoadPromise = (async () => {
      try {
        const parsed = JSON.parse(await fs.readFile(CACHE_FILE, "utf8"));
        if (parsed?.version !== CACHE_VERSION || parsed?.root !== SESSIONS_ROOT || !parsed?.entries) return;
        for (const [abs, entry] of Object.entries<CachedSummary>(parsed.entries)) {
          if (entry && typeof entry.key === "string" && entry.summary) summaryCache.set(abs, entry);
        }
      } catch {
        // Missing or unreadable cache; start empty.
      }
    })();
  }
  return cacheLoadPromise;
}

function saveCache(): Promise<void> {
  cacheSaveChain = cacheSaveChain.then(async () => {
    const tmp = `${CACHE_FILE}.${process.pid}.${++saveSeq}.tmp`;
    try {
      await fs.mkdir(path.dirname(CACHE_FILE), { recursive: true });
      const payload = JSON.stringify({
        version: CACHE_VERSION,
        root: SESSIONS_ROOT,
        entries: Object.fromEntries(summaryCache),
      });
      await fs.writeFile(tmp, payload);
      await fs.rename(tmp, CACHE_FILE);
    } catch {
      await fs.rm(tmp, { force: true }).catch(() => {});
    }
  });
  return cacheSaveChain;
}

function shortModel(model: string): string {
  return model.split("/").pop() ?? model;
}

function summarize(rel: string, entries: Entry[], stat: { mtimeMs: number; size: number }): SessionSummary {
  const header = entries.find((e) => e.type === "session") ?? {};
  let name: string | undefined;
  let firstUser = "";
  let cost = 0;
  let nestedCost = 0;
  let userMessages = 0;
  let assistantMessages = 0;
  let toolCalls = 0;
  const models = new Map<string, number>();

  for (const e of entries) {
    if (e.type === "session_info" && typeof e.name === "string") name = e.name || undefined;
    if (e.type === "usage") cost += costOf(e.usage);
    if ((e.type === "compaction" || e.type === "branch_summary") && e.usage) cost += costOf(e.usage);
    if (e.type !== "message") continue;
    const m = e.message ?? {};
    if (m.role === "user") {
      userMessages++;
      if (!firstUser) firstUser = textOf(m.content).trim();
    } else if (m.role === "assistant") {
      assistantMessages++;
      cost += costOf(m.usage);
      const key = shortModel(m.model ?? "unknown");
      models.set(key, (models.get(key) ?? 0) + 1);
      if (Array.isArray(m.content)) toolCalls += m.content.filter((c: any) => c?.type === "toolCall").length;
    } else if (m.role === "toolResult" && m.usage) {
      nestedCost += costOf(m.usage);
    }
  }

  const segments = rel.split(path.sep);
  const nested = segments.length > 2;
  let parentSession: string | undefined;
  if (nested) parentSession = path.join(segments[0], segments[1] + ".jsonl");
  else if (typeof header.parentSession === "string")
    parentSession = path.join(segments[0], path.basename(header.parentSession));

  const isSubagent = nested || (name?.startsWith("subagent-") ?? false);
  const title = (!isSubagent && name) || firstUser.replace(/\s+/g, " ").slice(0, 240) || name || "(empty session)";

  return {
    file: rel,
    name,
    title,
    created: ts(header) || stat.mtimeMs,
    modified: stat.mtimeMs,
    size: stat.size,
    cost,
    // Tool-reported nested cost; listSessions also counts child session files.
    subagentCost: nestedCost,
    models: [...models.entries()].sort((a, b) => b[1] - a[1]).map(([m]) => m),
    userMessages,
    assistantMessages,
    toolCalls,
    isSubagent,
    parentSession,
  };
}

interface PendingSummary {
  index: number;
  abs: string;
  stat: { mtimeMs: number; size: number };
  key: string;
}

export async function listSessions(folderId: string): Promise<SessionSummary[]> {
  const folderAbs = resolveInRoot(folderId);
  const [files] = await Promise.all([listSessionFiles(folderAbs), loadCache()]);
  const summaries: (SessionSummary | undefined)[] = new Array(files.length);
  const misses: PendingSummary[] = [];

  await mapLimit(
    files.map((abs, index) => ({ abs, index })),
    64,
    async ({ abs, index }) => {
      try {
        const stat = await fs.stat(abs);
        const key = `${stat.mtimeMs}:${stat.size}`;
        const cached = summaryCache.get(abs);
        if (cached?.key === key) {
          summaries[index] = cached.summary;
        } else {
          misses.push({ index, abs, stat, key });
        }
      } catch {
        // Ignore vanished or unreadable files.
      }
    },
  );

  let dirty = false;
  if (misses.length > 0) {
    await mapLimit(misses, 16, async ({ index, abs, stat, key }) => {
      try {
        const entries = parseSummaryLines(await fs.readFile(abs, "utf8"));
        const summary = summarize(path.relative(SESSIONS_ROOT, abs), entries, stat);
        summaryCache.set(abs, { key, summary });
        summaries[index] = summary;
        dirty = true;
      } catch {
        // Ignore vanished or unreadable files.
      }
    });
  }

  const fileSet = new Set(files);
  const folderPrefix = folderAbs + path.sep;
  for (const abs of summaryCache.keys()) {
    if (abs.startsWith(folderPrefix) && !fileSet.has(abs)) {
      summaryCache.delete(abs);
      dirty = true;
    }
  }
  if (dirty) await saveCache();

  const known = new Set(summaries.map((s) => s?.file));
  const childCost = new Map<string, number>();
  for (const s of summaries)
    if (s?.parentSession) childCost.set(s.parentSession, (childCost.get(s.parentSession) ?? 0) + s.cost);
  return summaries
    .filter((s): s is SessionSummary => !!s)
    .map((s) => ({
      ...s,
      parentSession: s.parentSession && known.has(s.parentSession) ? s.parentSession : undefined,
      subagentCost: Math.max(childCost.get(s.file) ?? 0, s.subagentCost),
    }))
    .sort((a, b) => b.modified - a.modified);
}

function summarizeArgs(args: any): string {
  if (!args || typeof args !== "object") return "";
  const pick =
    args.command ?? args.code ?? args.path ?? args.file_path ?? args.pattern ?? args.query ?? args.url ?? args.task ?? args.action;
  const s = typeof pick === "string" ? pick : JSON.stringify(args);
  const line = s.split("\n").find((l: string) => l.trim()) ?? "";
  return line.length > 160 ? line.slice(0, 160) + "…" : line;
}

function activePath(entries: Entry[]): { path: Entry[]; branches: number } {
  const byId = new Map<string, Entry>();
  const childCount = new Map<string, number>();
  for (const e of entries) {
    if (e.type === "session" || !e.id) continue;
    byId.set(e.id, e);
    if (e.parentId) childCount.set(e.parentId, (childCount.get(e.parentId) ?? 0) + 1);
  }
  const branches = [...childCount.values()].filter((n) => n > 1).length;
  let leaf: Entry | undefined;
  for (let i = entries.length - 1; i >= 0; i--) {
    if (entries[i].type !== "session" && entries[i].id) {
      leaf = entries[i];
      break;
    }
  }
  const out: Entry[] = [];
  const seen = new Set<string>();
  while (leaf && !seen.has(leaf.id)) {
    seen.add(leaf.id);
    out.push(leaf);
    leaf = leaf.parentId ? byId.get(leaf.parentId) : undefined;
  }
  return { path: out.reverse(), branches };
}

function buildItems(pathEntries: Entry[]): Item[] {
  const items: Item[] = [];
  let turn: Extract<Item, { kind: "assistant" }> | undefined;
  let turnStart = 0;
  const calls = new Map<string, ToolCallInfo>();
  let seenMessage = false;
  let lastModel: string | undefined;

  const note = (e: Entry, label: string, text: string, opts: { tone?: "warn"; minor?: boolean } = {}) => {
    turn = undefined;
    items.push({ kind: "note", id: e.id, ts: ts(e), label, text, ...opts });
  };

  for (const e of pathEntries) {
    switch (e.type) {
      case "message": {
        const m = e.message ?? {};
        if (m.role === "user") {
          seenMessage = true;
          turn = undefined;
          const images = Array.isArray(m.content) ? m.content.filter((c: any) => c?.type === "image").length : 0;
          items.push({ kind: "user", id: e.id, ts: ts(e), text: textOf(m.content), images });
          turnStart = ts(e);
        } else if (m.role === "assistant") {
          seenMessage = true;
          if (!turn) {
            turn = { kind: "assistant", id: e.id, ts: ts(e), blocks: [], models: [], cost: 0 };
            items.push(turn);
            if (!turnStart) turnStart = ts(e);
          }
          lastModel = `${m.provider}/${m.model}`;
          const model = shortModel(m.model ?? "unknown");
          if (!turn.models.includes(model)) turn.models.push(model);
          turn.cost += costOf(m.usage);
          turn.durationMs = Math.max(0, ts(e) - turnStart);
          if (m.errorMessage && (m.stopReason === "error" || m.stopReason === "aborted")) turn.error = m.errorMessage;
          else if (m.stopReason === "aborted") turn.error = "Aborted";
          for (const c of Array.isArray(m.content) ? m.content : []) {
            if (c?.type === "text" && typeof c.text === "string" && c.text.trim()) {
              turn.blocks.push({ type: "text", text: c.text });
            } else if (c?.type === "toolCall") {
              const info: ToolCallInfo = { name: c.name, summary: summarizeArgs(c.arguments) };
              if (c.id) calls.set(c.id, info);
              const last = turn.blocks.at(-1);
              if (last?.type === "tools") last.calls.push(info);
              else turn.blocks.push({ type: "tools", calls: [info] } satisfies Block);
            }
          }
        } else if (m.role === "toolResult") {
          const info = calls.get(m.toolCallId);
          if (info && m.isError) info.isError = true;
        } else if (m.role === "bashExecution") {
          note(e, "Shell", `$ ${m.command}${m.output ? "\n" + String(m.output).slice(0, 4000) : ""}`);
        } else if (m.role === "custom" && m.display) {
          note(e, m.customType ?? "Extension", textOf(m.content), { minor: true });
        }
        break;
      }
      case "custom_message":
        if (e.display) note(e, e.customType ?? "Extension", textOf(e.content), { minor: true });
        break;
      case "compaction":
        turn = undefined;
        items.push({
          kind: "marker",
          id: e.id,
          ts: ts(e),
          event: "compaction",
          label: "Context compacted",
          value: `${Math.round((e.tokensBefore ?? 0) / 1000)}k tokens`,
          body: e.summary ?? "",
        });
        break;
      case "branch_summary":
        note(e, "Branch summary", e.summary ?? "", { tone: "warn" });
        break;
      case "model_change": {
        if (!seenMessage) break;
        turn = undefined;
        // Cycling through models back to back only matters for the final pick.
        const last = items.at(-1);
        if (last?.kind === "marker" && last.event === "model") items.pop();
        const key = `${e.provider}/${e.modelId}`;
        if (key === lastModel) break;
        items.push({
          kind: "marker",
          id: e.id,
          ts: ts(e),
          event: "model",
          label: "Switched to",
          value: shortModel(e.modelId ?? "unknown"),
          title: key,
        });
        break;
      }
    }
  }
  return items;
}

export async function getSession(rel: string): Promise<SessionDetail> {
  const abs = resolveInRoot(rel);
  const stat = await fs.stat(abs);
  const entries = parseLines(await fs.readFile(abs, "utf8"));
  const summary = summarize(path.relative(SESSIONS_ROOT, abs), entries, stat);
  const header = entries.find((e) => e.type === "session") ?? {};

  const tokens: Tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  const usage = new Map<string, ModelUsage>();
  const thinking = new Set<string>();
  for (const e of entries) {
    if (e.type === "thinking_level_change" && e.thinkingLevel) thinking.add(e.thinkingLevel);
    const m = e.message;
    if (e.type !== "message" || m?.role !== "assistant") continue;
    const u = m.usage ?? {};
    tokens.input += u.input ?? 0;
    tokens.output += u.output ?? 0;
    tokens.cacheRead += u.cacheRead ?? 0;
    tokens.cacheWrite += u.cacheWrite ?? 0;
    const key = `${m.provider}/${m.model}`;
    const mu = usage.get(key) ?? { model: shortModel(m.model ?? "unknown"), provider: m.provider, messages: 0, cost: 0 };
    mu.messages++;
    mu.cost += costOf(u);
    usage.set(key, mu);
  }

  const { path: active, branches } = activePath(entries);
  const lastTs = Math.max(...entries.map(ts), 0);

  return {
    summary,
    absPath: abs,
    cwd: header.cwd ?? "",
    durationMs: Math.max(0, lastTs - summary.created),
    tokens,
    modelUsage: [...usage.values()].sort((a, b) => b.cost - a.cost),
    thinkingLevels: [...thinking],
    branches,
    items: buildItems(active),
  };
}
