import type { IncomingMessage, ServerResponse } from "node:http";
import { SESSIONS_ROOT, getSession, listFolders, listSessions, listUsage } from "./sessions.ts";

export async function handleApi(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (!url.pathname.startsWith("/api/")) return false;

  try {
    let body: unknown;
    if (url.pathname === "/api/folders") {
      body = { root: SESSIONS_ROOT, folders: await listFolders() };
    } else if (url.pathname === "/api/sessions") {
      body = await listSessions(url.searchParams.get("folder") ?? "");
    } else if (url.pathname === "/api/usage") {
      body = await listUsage(url.searchParams.get("folder") ?? "");
    } else if (url.pathname === "/api/session") {
      body = await getSession(url.searchParams.get("file") ?? "");
    } else {
      res.statusCode = 404;
      res.end("Not found");
      return true;
    }

    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(body));
  } catch (err) {
    res.statusCode = 500;
    res.end(String(err));
  }

  return true;
}
