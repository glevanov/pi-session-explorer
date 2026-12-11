import solid from "@solidjs/vite-plugin";
import { defineConfig } from "vite";
import { sessionsApi } from "./server/plugin.ts";

export default defineConfig(({ isSsrBuild }) =>
  isSsrBuild
    ? {
        build: {
          emptyOutDir: false,
          ssr: "server/index.ts",
          rolldownOptions: { output: { entryFileNames: "server.mjs" } },
        },
      }
    : {
        plugins: [solid(), sessionsApi()],
        server: { port: 5199, open: true },
      },
);
