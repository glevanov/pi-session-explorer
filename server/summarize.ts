import path from "node:path";
import type { ModelTotals, SessionSummary, SubagentRun } from "../shared/types.ts";
import {
  entryTimestamp,
  extractCost,
  extractText,
  shortModelName,
  type RawUsage,
  type SessionEntry,
  type SessionHeaderEntry,
  type SubagentDetails,
} from "./jsonl.ts";

function addUsage(
  byModel: Map<string, ModelTotals>,
  provider: string,
  model: string,
  usage: RawUsage | undefined,
  messages: number,
): void {
  const key = `${provider}/${model}`;
  let totals = byModel.get(key);
  if (!totals) {
    totals = { provider, model, cost: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, messages: 0 };
    byModel.set(key, totals);
  }
  totals.cost += extractCost(usage);
  totals.input += usage?.input ?? 0;
  totals.output += usage?.output ?? 0;
  totals.cacheRead += usage?.cacheRead ?? 0;
  totals.cacheWrite += usage?.cacheWrite ?? 0;
  totals.messages += messages;
}

const THINKING_SUFFIX = /:(off|minimal|low|medium|high|xhigh|max)$/;

function subagentRuns(details: SubagentDetails | undefined, folder: string): SubagentRun[] {
  const completed = (details?.completions ?? []).flatMap((completion) => completion.results ?? []);
  return [...(details?.results ?? []), ...completed].map((result) => {
    const fullModel = result.model ?? "unknown";
    const providerEnd = fullModel.indexOf("/");
    // Session files may have been recorded under another home directory; match within the folder.
    const sessionFile = result.sessionFile?.match(/\/sessions\/[^/]+\/(.+)$/)?.[1];
    return {
      provider: providerEnd === -1 ? "" : fullModel.slice(0, providerEnd),
      model: shortModelName(fullModel).replace(THINKING_SUFFIX, ""),
      cost: result.usage?.cost ?? 0,
      input: result.usage?.input ?? 0,
      output: result.usage?.output ?? 0,
      cacheRead: result.usage?.cacheRead ?? 0,
      cacheWrite: result.usage?.cacheWrite ?? 0,
      messages: result.usage?.turns ?? 0,
      sessionFile: sessionFile && path.join(folder, sessionFile),
    };
  });
}

function resolveParentSession(
  relPath: string,
  header: SessionHeaderEntry | undefined,
): { parentSession?: string; isNested: boolean } {
  const segments = relPath.split(path.sep);
  const isNested = segments.length > 2;
  if (isNested) {
    return { parentSession: path.join(segments[0], segments[1] + ".jsonl"), isNested };
  }
  if (typeof header?.parentSession === "string") {
    return { parentSession: path.join(segments[0], path.basename(header.parentSession)), isNested };
  }
  return { isNested };
}

function buildTitle(name: string | undefined, firstUserMessage: string, isSubagent: boolean): string {
  if (!isSubagent && name) return name;
  const firstLine = firstUserMessage.replace(/\s+/g, " ").slice(0, 240);
  return firstLine || name || "(empty session)";
}

export function summarizeSession(
  relPath: string,
  entries: SessionEntry[],
  stat: { mtimeMs: number; size: number },
): SessionSummary {
  const header = entries.find((entry): entry is SessionHeaderEntry => entry.type === "session");
  let name: string | undefined;
  let firstUserMessage = "";
  let cost = 0;
  let nestedCost = 0;
  let userMessages = 0;
  let assistantMessages = 0;
  let toolCalls = 0;
  const modelCounts = new Map<string, number>();
  const usageByModel = new Map<string, ModelTotals>();
  const runs: SubagentRun[] = [];
  const headerTime = entryTimestamp(header);
  const folder = relPath.split(path.sep)[0];

  for (const entry of entries) {
    // Forks copy their parent's entries with the original timestamps.
    const timestamp = entryTimestamp(entry);
    const copied = timestamp > 0 && timestamp < headerTime;
    if (entry.type === "session_info" && typeof entry.name === "string") {
      name = entry.name || undefined;
    } else if (entry.type === "usage" || entry.type === "compaction" || entry.type === "branch_summary") {
      if (entry.usage && !copied) {
        cost += extractCost(entry.usage);
        addUsage(usageByModel, "", entry.type, entry.usage, 0);
      }
    } else if (entry.type === "message" && entry.message) {
      const message = entry.message;
      if (message.role === "user") {
        userMessages++;
        if (!firstUserMessage) {
          firstUserMessage = extractText(message.content).trim();
        }
      } else if (message.role === "assistant") {
        assistantMessages++;
        const model = shortModelName(message.model ?? "unknown");
        if (!copied) {
          cost += extractCost(message.usage);
          addUsage(usageByModel, message.provider ?? "", model, message.usage, 1);
        }
        modelCounts.set(model, (modelCounts.get(model) ?? 0) + 1);
        if (Array.isArray(message.content)) {
          toolCalls += message.content.filter((block) => block?.type === "toolCall").length;
        }
      } else if (message.role === "toolResult" && message.usage && !copied) {
        nestedCost += extractCost(message.usage);
        runs.push(...subagentRuns(message.details, folder));
      }
    }
  }

  const { parentSession, isNested } = resolveParentSession(relPath, header);
  const isSubagent = isNested || (name?.startsWith("subagent-") ?? false);
  const models = [...modelCounts.entries()].sort((a, b) => b[1] - a[1]).map(([model]) => model);

  return {
    file: relPath,
    name,
    title: buildTitle(name, firstUserMessage, isSubagent),
    created: headerTime || stat.mtimeMs,
    modified: stat.mtimeMs,
    size: stat.size,
    cost,
    subagentCost: nestedCost,
    usage: [...usageByModel.values()].filter((totals) => totals.cost > 0 || totals.messages > 0),
    subagentRuns: runs,
    models,
    userMessages,
    assistantMessages,
    toolCalls,
    isSubagent,
    parentSession,
  };
}

/** Runs without a session file; only the parent's tool result records their cost. */
export function orphanSubagentRuns(summary: SessionSummary, knownFiles: Set<string>): SubagentRun[] {
  return summary.subagentRuns.filter((run) => !run.sessionFile || !knownFiles.has(run.sessionFile));
}

export function attachSubagentCosts(summaries: SessionSummary[]): SessionSummary[] {
  const knownFiles = new Set(summaries.map((summary) => summary.file));
  const childCostByParent = new Map<string, number>();

  for (const summary of summaries) {
    if (summary.parentSession) {
      const prev = childCostByParent.get(summary.parentSession) ?? 0;
      childCostByParent.set(summary.parentSession, prev + summary.cost);
    }
  }

  return summaries
    .map((summary) => ({
      ...summary,
      parentSession: summary.parentSession && knownFiles.has(summary.parentSession) ? summary.parentSession : undefined,
      subagentCost:
        (childCostByParent.get(summary.file) ?? 0) +
        orphanSubagentRuns(summary, knownFiles).reduce((sum, run) => sum + run.cost, 0),
    }))
    .sort((a, b) => b.modified - a.modified);
}
