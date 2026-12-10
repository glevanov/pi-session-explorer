import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { sessionsApi } from "./server/plugin.ts";

export default defineConfig({
  plugins: [react(), sessionsApi()],
  server: { port: 5199, open: true },
  preview: { port: 5199 },
});
