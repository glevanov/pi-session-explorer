import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApi } from "./api.ts";

const SELF = fileURLToPath(import.meta.url);
const DIST_DIR = path.dirname(SELF);

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

function parsePort(argv: string[]): number {
  let raw = process.env.PORT;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-p" || arg === "--port") raw = argv[++i];
    else if (arg.startsWith("--port=")) raw = arg.slice("--port=".length);
  }
  if (raw === undefined) return 5199;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid port: ${raw}`);
  }
  return port;
}

async function serveStatic(req: http.IncomingMessage, res: http.ServerResponse) {
  const url = new URL(req.url ?? "/", "http://localhost");
  let pathname: string;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.statusCode = 400;
    return res.end("Bad request");
  }

  const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const abs = path.resolve(DIST_DIR, rel);
  if (!abs.startsWith(DIST_DIR + path.sep) || abs === SELF) {
    res.statusCode = 404;
    return res.end("Not found");
  }

  let data: Buffer;
  try {
    data = await fs.readFile(abs);
  } catch (err: any) {
    if (err?.code === "ENOENT" || err?.code === "EISDIR") {
      res.statusCode = 404;
      return res.end("Not found");
    }
    throw err;
  }

  res.setHeader("content-type", MIME[path.extname(abs)] ?? "application/octet-stream");
  if (rel.startsWith("assets/")) {
    res.setHeader("cache-control", "public, max-age=31536000, immutable");
  }
  res.end(req.method === "HEAD" ? undefined : data);
}

const host = process.env.HOST ?? "127.0.0.1";
const port = parsePort(process.argv.slice(2));
const handleApi = createApi();

const server = http.createServer((req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.statusCode = 405;
    res.end("Method not allowed");
    return;
  }
  void (async () => {
    try {
      if (await handleApi(req, res)) return;
      await serveStatic(req, res);
    } catch (err) {
      res.statusCode = 500;
      res.end(String(err));
    }
  })();
});

server.listen(port, host, () => {
  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : port;
  const displayHost = host === "127.0.0.1" ? "localhost" : host;
  console.log(`http://${displayHost}:${actualPort}`);
});
