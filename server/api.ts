import type { IncomingMessage, ServerResponse } from "node:http";
import type { ModelAliases, UsageResponse } from "../shared/types.ts";
import { loadModelAliases } from "./modelAliases.ts";
import { SESSIONS_ROOT, getSession, listFolders, listSessions, listUsage } from "./sessions.ts";
import { watchFolder } from "./watch.ts";

export function createApi() {
  const modelAliases = loadModelAliases();
  return (req: IncomingMessage, res: ServerResponse) => handleApi(req, res, modelAliases);
}

async function handleApi(
  req: IncomingMessage,
  res: ServerResponse,
  modelAliases: Promise<ModelAliases>,
): Promise<boolean> {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (!url.pathname.startsWith("/api/")) return false;

  try {
    let body: unknown;
    if (url.pathname === "/api/folders") {
      body = { root: SESSIONS_ROOT, folders: await listFolders() };
    } else if (url.pathname === "/api/sessions") {
      body = await listSessions(url.searchParams.get("folder") ?? "");
    } else if (url.pathname === "/api/usage") {
      body = {
        records: await listUsage(url.searchParams.get("folder") ?? ""),
        modelAliases: await modelAliases,
      } satisfies UsageResponse;
    } else if (url.pathname === "/api/session") {
      body = await getSession(url.searchParams.get("file") ?? "");
    } else if (url.pathname === "/api/watch") {
      watchFolder(req, res, url.searchParams.get("folder") ?? "");
      return true;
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
