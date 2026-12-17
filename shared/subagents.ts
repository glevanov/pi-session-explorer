import type { SessionSummary, SubagentRun } from "./types.ts";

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
