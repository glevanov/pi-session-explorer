import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { generateMockSessions } from "./generate.ts";

const mockRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".mock");
const sessionsDir = path.join(mockRoot, "sessions");

// Set before the server modules load: they read these at import time.
process.env.PI_CODING_AGENT_SESSION_DIR = sessionsDir;
process.env.XDG_CACHE_HOME = path.join(mockRoot, "cache");
process.env.XDG_CONFIG_HOME = path.join(mockRoot, "config");

const count = await generateMockSessions({ dir: sessionsDir });
console.log(`Generated ${count} mock sessions in ${sessionsDir}`);

const server = await createServer();
await server.listen();
server.printUrls();
