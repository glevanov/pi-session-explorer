import type { ModelAliases } from "../shared/types.ts";

/**
 * Recorded model name → canonical name. Fireworks writes "p" for "." ("v4p1"), GitHub Copilot
 * writes "4.7" for Anthropic's "4-7", and dated snapshots ("-1017") fold into the base model.
 */
const MODEL_ALIASES: ModelAliases = {
  "deepseek-v4-flash-0731": "deepseek-v4-flash",
  "deepseek-v4-pro-0813": "deepseek-v4-pro",
  "deepseek-v4p1-flash": "deepseek-v4.1-flash",
  "deepseek-v4p1-flash-1017": "deepseek-v4.1-flash",
  "deepseek-v4.1-flash-1017": "deepseek-v4.1-flash",
  "glm-5p2": "glm-5.2",
  "glm-5p2-fast": "glm-5.2-fast",
  "glm-5p3": "glm-5.3",
  "glm-5p3-flash": "glm-5.3-flash",
  "kimi-k3p1-pro": "kimi-k3.1-pro",
  "claude-opus-4.5": "claude-opus-4-5",
  "claude-opus-4.6": "claude-opus-4-6",
  "claude-opus-4.7": "claude-opus-4-7",
};

export function canonicalModel(name: string, aliases?: ModelAliases): string {
  if (aliases && Object.hasOwn(aliases, name)) return aliases[name];
  return Object.hasOwn(MODEL_ALIASES, name) ? MODEL_ALIASES[name] : name;
}
