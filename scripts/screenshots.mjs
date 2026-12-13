import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { createServer } from "vite";
import { generateMockSessions } from "../mocks/generate.ts";

const { chromium } = createRequire(import.meta.url)("playwright");
const root = path.resolve(".mock/screenshots");
const output = path.join(root, "images");
const sessionsDir = path.join(root, "sessions");
const now = new Date("2026-12-13T13:37:00Z");
const mockDataEnd = now.getTime() - 2 * 60 * 60 * 1000;

// Set before generating sessions and starting the server: both read these.
process.env.TZ = "UTC";
process.env.PI_CODING_AGENT_SESSION_DIR = sessionsDir;
process.env.XDG_CACHE_HOME = path.join(root, "cache");
process.env.XDG_CONFIG_HOME = path.join(root, "config");

await generateMockSessions({ dir: sessionsDir, now: mockDataEnd });
await mkdir(output, { recursive: true });
const server = await createServer({ server: { host: "127.0.0.1", port: 0, open: false } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1512, height: 828 },
    deviceScaleFactor: 2,
    colorScheme: "light",
    timezoneId: "UTC",
    locale: "en-US",
  });
  await page.clock.setFixedTime(now);
  const capture = (name) => page.screenshot({ path: path.join(output, `${name}.png`), animations: "disabled" });
  await page.goto(server.resolvedUrls.local[0]);
  await page.getByRole("button", { name: "7 days", exact: true }).click();
  const split = page.locator("section").filter({ has: page.getByRole("heading", { name: "Cost split" }) });
  await split.waitFor();
  await capture("usage");
  await split.evaluate((panel) => panel.scrollIntoView({ block: "start" }));
  await capture("cost-split");

  await page.getByRole("button", { name: "Sessions", exact: true }).click();
  await page.getByRole("button", { name: /^pi-session-explorer / }).click();
  await page.getByRole("button", { name: /^Model aliases / }).first().click();
  await page.getByText("Show tool calls", { exact: true }).waitFor();
  await capture("session");
  console.log(`Screenshots saved to ${output}`);
} finally {
  await browser?.close();
  await server.close();
}
