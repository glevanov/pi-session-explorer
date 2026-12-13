import type { Plugin } from "vite";
import { createApi } from "./api.ts";

export function sessionsApi(): Plugin {
  return {
    name: "pi-sessions-api",
    configureServer(server) {
      const handleApi = createApi();
      server.middlewares.use((req, res, next) => {
        void handleApi(req, res).then((handled) => {
          if (!handled) next();
        }, next);
      });
    },
  };
}
