import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { ModelAliases } from "../shared/types.ts";

const MODEL_ALIASES_FILE = path.join(
  process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"),
  "pi-session-explorer",
  "model-aliases.json",
);

export async function loadModelAliases(file = MODEL_ALIASES_FILE): Promise<ModelAliases> {
  try {
    const aliases: unknown = JSON.parse(await fs.readFile(file, "utf8"));
    if (
      !aliases ||
      typeof aliases !== "object" ||
      Array.isArray(aliases) ||
      !Object.entries(aliases).every(
        ([name, canonical]) => name.trim() && typeof canonical === "string" && canonical.trim(),
      )
    ) {
      throw new Error("Expected a JSON object mapping model IDs to non-empty strings");
    }
    return aliases as ModelAliases;
  } catch (err) {
    if (!(err instanceof Error && "code" in err && err.code === "ENOENT")) {
      console.warn(`Could not load model aliases from ${file}: ${err}`);
    }
    return {};
  }
}
