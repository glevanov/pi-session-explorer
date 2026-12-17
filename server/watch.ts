import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { SessionsUpdate } from "../shared/types.ts";
import { isSessionFile, readSessionSummary, resolveInRoot } from "./sessions.ts";

// A busy session writes several entries per second; batch them.
const DEBOUNCE_MS = 300;

/** Streams changes to one folder's sessions as server-sent events until the client disconnects. */
export function watchFolder(req: IncomingMessage, res: ServerResponse, folderId: string): void {
  const folderAbs = resolveInRoot(folderId);
  const changedFiles = new Set<string>();
  let timer: NodeJS.Timeout | undefined;
  let flushing = false;

  const schedule = () => {
    if (!timer && !flushing) timer = setTimeout(() => void flush(), DEBOUNCE_MS);
  };

  const flush = async () => {
    timer = undefined;
    flushing = true;
    const files = [...changedFiles];
    changedFiles.clear();

    const update: SessionsUpdate = { updated: [], removed: [] };
    for (const file of files) {
      const summary = await readSessionSummary(path.join(folderAbs, file));
      if (summary) update.updated.push(summary);
      else update.removed.push(path.join(folderId, file));
    }
    if (!res.writableEnded) res.write(`data: ${JSON.stringify(update)}\n\n`);

    flushing = false;
    if (changedFiles.size > 0) schedule();
  };

  const watcher = fs.watch(folderAbs, { recursive: true }, (_event, filename) => {
    if (!filename || !isSessionFile(filename)) return;
    changedFiles.add(filename);
    schedule();
  });
  watcher.on("error", () => res.end());

  req.on("close", () => {
    watcher.close();
    clearTimeout(timer);
  });

  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
  res.flushHeaders();
}
