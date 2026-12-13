import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { SessionSummary } from "../shared/types.ts";

const CACHE_VERSION = 2;
const CACHE_FILE = path.join(
  process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache"),
  "pi-session-explorer",
  "summaries.json",
);

interface CachedSummary {
  key: string;
  summary: SessionSummary;
}

const summaryCache = new Map<string, CachedSummary>();
let cacheLoadPromise: Promise<void> | undefined;
let cacheSaveChain: Promise<void> = Promise.resolve();
let saveSeq = 0;

export function getCachedSummary(absPath: string, cacheKey: string): SessionSummary | undefined {
  const cached = summaryCache.get(absPath);
  return cached?.key === cacheKey ? cached.summary : undefined;
}

export function setCachedSummary(absPath: string, cacheKey: string, summary: SessionSummary): void {
  summaryCache.set(absPath, { key: cacheKey, summary });
}

export function pruneFolderCache(folderAbs: string, activeFiles: Set<string>): boolean {
  let removed = false;
  const folderPrefix = folderAbs + path.sep;
  for (const absPath of summaryCache.keys()) {
    if (absPath.startsWith(folderPrefix) && !activeFiles.has(absPath)) {
      summaryCache.delete(absPath);
      removed = true;
    }
  }
  return removed;
}

export function loadSummaryCache(sessionsRoot: string): Promise<void> {
  if (!cacheLoadPromise) {
    cacheLoadPromise = (async () => {
      try {
        const raw = await fs.readFile(CACHE_FILE, "utf8");
        const parsed = JSON.parse(raw);
        if (parsed?.version !== CACHE_VERSION || parsed?.root !== sessionsRoot || !parsed?.entries) return;
        for (const [absPath, entry] of Object.entries<CachedSummary>(parsed.entries)) {
          if (entry && typeof entry.key === "string" && entry.summary) {
            summaryCache.set(absPath, entry);
          }
        }
      } catch {
        // Missing or unreadable cache; start empty.
      }
    })();
  }
  return cacheLoadPromise;
}

export function saveSummaryCache(sessionsRoot: string): Promise<void> {
  cacheSaveChain = cacheSaveChain.then(async () => {
    const tmpFile = `${CACHE_FILE}.${process.pid}.${++saveSeq}.tmp`;
    try {
      await fs.mkdir(path.dirname(CACHE_FILE), { recursive: true });
      const payload = JSON.stringify({
        version: CACHE_VERSION,
        root: sessionsRoot,
        entries: Object.fromEntries(summaryCache),
      });
      await fs.writeFile(tmpFile, payload);
      await fs.rename(tmpFile, CACHE_FILE);
    } catch {
      await fs.rm(tmpFile, { force: true }).catch(() => {});
    }
  });
  return cacheSaveChain;
}
