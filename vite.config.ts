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
        build: {
          // Vite's virtual preload polyfill isn't covered by its license report.
          modulePreload: { polyfill: false },
          license: { fileName: "THIRD-PARTY-LICENSES.md" },
        },
        server: { port: 5199, open: true },
      },
);
