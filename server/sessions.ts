import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { FolderInfo, SessionDetail, SessionSummary, UsageRecord } from "../shared/types.ts";
import { prettyPath } from "../shared/paths.ts";
import { attachSubagentCosts, orphanSubagentRuns } from "../shared/subagents.ts";
import {
  getCachedSummary,
  loadSummaryCache,
  pruneFolderCache,
  saveSummaryCache,
  setCachedSummary,
} from "./cache.ts";
import { activePath, buildItems, collectSessionMetrics } from "./conversation.ts";
import {
  entryTimestamp,
  parseLines,
  parseSummaryLines,
  readFirstLine,
  type SessionHeaderEntry,
} from "./jsonl.ts";
import { summarizeSession } from "./summarize.ts";

export const SESSIONS_ROOT = path.resolve(
  process.env.PI_CODING_AGENT_SESSION_DIR ??
    path.join(process.env.PI_CODING_AGENT_DIR ?? path.join(os.homedir(), ".pi", "agent"), "sessions"),
);

const SKIP_DIRS = new Set(["subagent-artifacts"]);
const MAX_DEPTH = 4;

export function resolveInRoot(relPath: string): string {
  const absPath = path.resolve(SESSIONS_ROOT, relPath);
  if (!absPath.startsWith(SESSIONS_ROOT + path.sep)) throw new Error("Invalid path");
  return absPath;
}

function decodeFolderName(name: string): string {
  return "/" + name.replace(/^--/, "").replace(/--$/, "").replaceAll("-", "/");
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      results[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

async function listSessionFiles(folderAbs: string): Promise<string[]> {
  const files: string[] = [];

  async function walk(dir: string, depth: number): Promise<void> {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    const subdirs: Promise<void>[] = [];
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth < MAX_DEPTH && !SKIP_DIRS.has(entry.name)) {
          subdirs.push(walk(fullPath, depth + 1));
        }
      } else if (entry.isFile() && entry.name.endsWith(".jsonl")) {
        files.push(fullPath);
      }
    }

    if (subdirs.length > 0) await Promise.all(subdirs);
  }

  await walk(folderAbs, 0);
  return files;
}

/** Whether `listSessionFiles` would find this file, given its path relative to the folder. */
export function isSessionFile(relPath: string): boolean {
  const segments = relPath.split(path.sep);
  return (
    relPath.endsWith(".jsonl") &&
    segments.length <= MAX_DEPTH + 1 &&
    !segments.some((segment) => SKIP_DIRS.has(segment))
  );
}

export async function listFolders(): Promise<FolderInfo[]> {
  const dirs = (await fs.readdir(SESSIONS_ROOT, { withFileTypes: true })).filter((entry) => entry.isDirectory());

  const folders = await Promise.all(
    dirs.map(async (dir): Promise<FolderInfo | undefined> => {
      const folderAbs = path.join(SESSIONS_ROOT, dir.name);
      const files = (await fs.readdir(folderAbs)).filter((file) => file.endsWith(".jsonl"));
      if (files.length === 0) return undefined;

      const stats = await Promise.all(files.map((file) => fs.stat(path.join(folderAbs, file))));
      let newestIndex = 0;
      for (let i = 1; i < stats.length; i++) {
        if (stats[i].mtimeMs > stats[newestIndex].mtimeMs) newestIndex = i;
      }

      const header = await readFirstLine(path.join(folderAbs, files[newestIndex]));
      const cwd = header?.type === "session" && typeof header.cwd === "string" ? header.cwd : decodeFolderName(dir.name);

      return {
        id: dir.name,
        path: cwd,
        label: prettyPath(cwd),
        sessionCount: files.length,
        lastModified: stats[newestIndex].mtimeMs,
      };
    }),
  );

  return folders.filter((folder): folder is FolderInfo => !!folder).sort((a, b) => b.lastModified - a.lastModified);
}

interface PendingSummary {
  index: number;
  absPath: string;
  stat: { mtimeMs: number; size: number };
  cacheKey: string;
}

async function loadFolderSummaries(folderId: string): Promise<{ summaries: SessionSummary[]; cacheDirty: boolean }> {
  const folderAbs = resolveInRoot(folderId);
  const [files] = await Promise.all([listSessionFiles(folderAbs), loadSummaryCache(SESSIONS_ROOT)]);
  const summaries: (SessionSummary | undefined)[] = new Array(files.length);
  const cacheMisses: PendingSummary[] = [];

  await mapLimit(
    files.map((absPath, index) => ({ absPath, index })),
    64,
    async ({ absPath, index }) => {
      try {
        const stat = await fs.stat(absPath);
        const cacheKey = `${stat.mtimeMs}:${stat.size}`;
        const cached = getCachedSummary(absPath, cacheKey);
        if (cached) {
          summaries[index] = cached;
        } else {
          cacheMisses.push({ index, absPath, stat, cacheKey });
        }
      } catch {
        // Ignore vanished or unreadable files.
      }
    },
  );

  let cacheDirty = false;
  if (cacheMisses.length > 0) {
    await mapLimit(cacheMisses, 16, async ({ index, absPath, stat, cacheKey }) => {
      try {
        const entries = parseSummaryLines(await fs.readFile(absPath, "utf8"));
        const summary = summarizeSession(path.relative(SESSIONS_ROOT, absPath), entries, stat);
        setCachedSummary(absPath, cacheKey, summary);
        summaries[index] = summary;
        cacheDirty = true;
      } catch {
        // Ignore vanished or unreadable files.
      }
    });
  }

  if (pruneFolderCache(folderAbs, new Set(files))) {
    cacheDirty = true;
  }

  return { summaries: summaries.filter((summary): summary is SessionSummary => !!summary), cacheDirty };
}

/** Summary without subagent costs attached, or undefined if the file is gone. */
export async function readSessionSummary(absPath: string): Promise<SessionSummary | undefined> {
  try {
    const stat = await fs.stat(absPath);
    const cacheKey = `${stat.mtimeMs}:${stat.size}`;
    const cached = getCachedSummary(absPath, cacheKey);
    if (cached) return cached;
    const entries = parseSummaryLines(await fs.readFile(absPath, "utf8"));
    const summary = summarizeSession(path.relative(SESSIONS_ROOT, absPath), entries, stat);
    setCachedSummary(absPath, cacheKey, summary);
    return summary;
  } catch {
    return undefined;
  }
}

export async function listSessions(folderId: string): Promise<SessionSummary[]> {
  const { summaries, cacheDirty } = await loadFolderSummaries(folderId);
  if (cacheDirty) await saveSummaryCache(SESSIONS_ROOT);
  return attachSubagentCosts(summaries);
}

/** Usage of every session in one folder, or in all folders when `folderId` is empty. */
export async function listUsage(folderId: string): Promise<UsageRecord[]> {
  const folderIds = folderId ? [folderId] : (await listFolders()).map((folder) => folder.id);
  const loaded = await mapLimit(folderIds, 4, loadFolderSummaries);
  if (loaded.some((result) => result.cacheDirty)) await saveSummaryCache(SESSIONS_ROOT);

  const records: UsageRecord[] = [];
  for (const { summaries } of loaded) {
    const knownFiles = new Set(summaries.map((summary) => summary.file));
    for (const summary of summaries) {
      records.push({ created: summary.created, subagent: summary.isSubagent, models: summary.usage });
      for (const run of orphanSubagentRuns(summary, knownFiles)) {
        records.push({ created: summary.created, subagent: true, models: [run] });
      }
    }
  }
  return records;
}

export async function getSession(relPath: string): Promise<SessionDetail> {
  const absPath = resolveInRoot(relPath);
  const stat = await fs.stat(absPath);
  const entries = parseLines(await fs.readFile(absPath, "utf8"));
  const summary = summarizeSession(path.relative(SESSIONS_ROOT, absPath), entries, stat);
  const header = entries.find((entry): entry is SessionHeaderEntry => entry.type === "session");

  const { tokens, modelUsage, thinkingLevels } = collectSessionMetrics(entries);
  const { path: activeEntries, branches } = activePath(entries);
  const lastTimestamp = Math.max(...entries.map(entryTimestamp), 0);

  return {
    summary,
    absPath,
    cwd: header?.cwd ?? "",
    durationMs: Math.max(0, lastTimestamp - summary.created),
    tokens,
    modelUsage,
    thinkingLevels,
    branches,
    items: buildItems(activeEntries),
  };
}
