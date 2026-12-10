import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import { SESSIONS_ROOT, getSession, listFolders, listSessions } from "./sessions.ts";

type Next = (err?: unknown) => void;

async function handle(req: IncomingMessage, res: ServerResponse, next: Next) {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (!url.pathname.startsWith("/api/")) return next();
  try {
    let body: unknown;
    if (url.pathname === "/api/folders") body = { root: SESSIONS_ROOT, folders: await listFolders() };
    else if (url.pathname === "/api/sessions") body = await listSessions(url.searchParams.get("folder") ?? "");
    else if (url.pathname === "/api/session") body = await getSession(url.searchParams.get("file") ?? "");
    else {
      res.statusCode = 404;
      return res.end("Not found");
    }
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(body));
  } catch (err) {
    res.statusCode = 500;
    res.end(String(err));
  }
}

/** Serves the read-only session API from the Vite dev/preview server. */
export function sessionsApi(): Plugin {
  return {
    name: "pi-sessions-api",
    configureServer(server) {
      server.middlewares.use((req, res, next) => void handle(req, res, next));
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => void handle(req, res, next));
    },
  };
}
