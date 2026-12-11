import solid from "@solidjs/vite-plugin";
import { defineConfig } from "vite";
import { sessionsApi } from "./server/plugin.ts";

export default defineConfig({
  plugins: [solid(), sessionsApi()],
  server: { port: 5199, open: true },
  preview: { port: 5199 },
});
