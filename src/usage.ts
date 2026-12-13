import type { ModelAliases, ModelTotals, UsageRecord } from "../shared/types.ts";
import { canonicalModel } from "./modelAliases.ts";

export type Range = "day" | "last7" | "week" | "last30" | "month" | "year" | "all";
export type Grouping = "week" | "month";
type Unit = "hour" | "day" | "week" | "month" | "year";

export const RANGES: Range[] = ["day", "last7", "week", "last30", "month", "year", "all"];
/** Days in each rolling range, which ends today. */
const ROLLING_DAYS: Partial<Record<Range, number>> = { last7: 7, last30: 30 };

export interface ModelRow extends ModelTotals {
  key: string;
  tokens: number;
  sessions: number;
  /** Recorded `provider/model` names merged into this row. */
  sources: string[];
}

export interface Totals {
  cost: number;
  subagentCost: number;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  sessions: number;
  subagentRuns: number;
}

export interface Bucket {
  start: Date;
  label: string;
  title: string;
  valuesByModel: Map<string, number>;
  total: number;
}

const WEEK_START = (() => {
  try {
    // Firefox and older Chrome expose `weekInfo` instead of `getWeekInfo()`.
    const locale = new Intl.Locale(navigator.language) as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number };
      weekInfo?: { firstDay: number };
    };
    const firstDay = (locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay;
    if (firstDay) return firstDay % 7;
  } catch {
    // Unsupported locale data; default to Monday.
  }
  return 1;
})();

const modelKey = (provider: string, model: string, mergeProviders: boolean) =>
  mergeProviders ? model : `${provider}/${model}`;

export const tokensOf = (totals: Pick<ModelTotals, "input" | "output" | "cacheRead" | "cacheWrite">) =>
  totals.input + totals.output + totals.cacheRead + totals.cacheWrite;

function startOf(unit: Unit, date: Date): Date {
  const start = new Date(date);
  if (unit === "hour") {
    start.setMinutes(0, 0, 0);
    return start;
  }
  start.setHours(0, 0, 0, 0);
  if (unit === "week") start.setDate(start.getDate() - ((start.getDay() - WEEK_START + 7) % 7));
  if (unit === "month" || unit === "year") start.setDate(1);
  if (unit === "year") start.setMonth(0);
  return start;
}

function add(unit: Unit, date: Date, count: number): Date {
  const next = new Date(date);
  if (unit === "hour") next.setHours(next.getHours() + count);
  else if (unit === "day") next.setDate(next.getDate() + count);
  else if (unit === "week") next.setDate(next.getDate() + 7 * count);
  else if (unit === "month") next.setMonth(next.getMonth() + count);
  else next.setFullYear(next.getFullYear() + count);
  return next;
}

function bucketUnit(range: Range, grouping: Grouping): Unit {
  if (range === "day") return "hour";
  if (range === "year" || range === "all") return grouping;
  return "day";
}

/** `offset` is 0 for the current period and negative for earlier ones. */
export function periodBounds(range: Range, offset: number, grouping: Grouping, earliest: number) {
  const now = new Date();
  if (range === "all") {
    const unit = bucketUnit(range, grouping);
    return { start: startOf(unit, new Date(earliest)), end: add(unit, startOf(unit, now), 1) };
  }
  const days = ROLLING_DAYS[range];
  if (days) {
    const end = add("day", startOf("day", now), 1 + offset * days);
    return { start: add("day", end, -days), end, previousStart: add("day", end, -2 * days) };
  }
  const unit = range as Unit;
  const start = add(unit, startOf(unit, now), offset);
  return { start, end: add(unit, start, 1), previousStart: add(unit, start, -1) };
}

const formatDate = (date: Date, options: Intl.DateTimeFormatOptions) => date.toLocaleDateString(undefined, options);

export function periodLabel(range: Range, start: Date, end: Date): string {
  const year = start.getFullYear() === new Date().getFullYear() ? undefined : "numeric";
  const lastDay = add("day", end, -1);
  if (range === "day") return formatDate(start, { weekday: "short", month: "short", day: "numeric", year });
  if (range === "month") return formatDate(start, { month: "long", year: "numeric" });
  if (range === "year") return String(start.getFullYear());
  if (range === "all") {
    return new Intl.DateTimeFormat(undefined, { month: "short", year: "numeric" }).formatRange(start, lastDay);
  }
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year }).formatRange(start, lastDay);
}

function dayLabel(range: Range, day: Date): string {
  if (range === "week" || range === "last7") return formatDate(day, { weekday: "short" });
  if (range === "last30") return formatDate(day, { month: "short", day: "numeric" });
  return String(day.getDate());
}

function bucketLabels(unit: Unit, range: Range, start: Date): { label: string; title: string } {
  if (unit === "hour") {
    return {
      label: String(start.getHours()),
      title: start.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric" }),
    };
  }
  if (unit === "day") {
    return { label: dayLabel(range, start), title: formatDate(start, { weekday: "short", month: "short", day: "numeric" }) };
  }
  if (unit === "week") {
    const weekStart = formatDate(start, { month: "short", day: "numeric" });
    return { label: weekStart, title: `Week of ${weekStart}, ${start.getFullYear()}` };
  }
  const monthLabel = range === "all" ? formatDate(start, { month: "short", year: "2-digit" }) : formatDate(start, { month: "short" });
  return { label: monthLabel, title: formatDate(start, { month: "long", year: "numeric" }) };
}

export function inPeriod(records: UsageRecord[], start: Date, end: Date): UsageRecord[] {
  const from = start.getTime();
  const to = end.getTime();
  return records.filter((record) => record.created >= from && record.created < to);
}

export function summarize(
  records: UsageRecord[],
  mergeProviders: boolean,
  modelAliases?: ModelAliases,
): { totals: Totals; models: ModelRow[] } {
  const totals: Totals = {
    cost: 0,
    subagentCost: 0,
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0,
    sessions: 0,
    subagentRuns: 0,
  };
  const byModel = new Map<string, ModelRow>();

  for (const record of records) {
    if (record.subagent) totals.subagentRuns++;
    else totals.sessions++;
    // Several spellings or providers can share a row; count the session once.
    const countedKeys = new Set<string>();
    for (const usage of record.models) {
      totals.cost += usage.cost;
      if (record.subagent) totals.subagentCost += usage.cost;
      totals.input += usage.input;
      totals.output += usage.output;
      totals.cacheRead += usage.cacheRead;
      totals.cacheWrite += usage.cacheWrite;

      const model = canonicalModel(usage.model, modelAliases);
      const key = modelKey(usage.provider, model, mergeProviders);
      let row = byModel.get(key);
      if (!row) {
        row = {
          key,
          model,
          provider: "",
          cost: 0,
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
          messages: 0,
          tokens: 0,
          sessions: 0,
          sources: [],
        };
        byModel.set(key, row);
      }
      const source = `${usage.provider}/${usage.model}`;
      if (!row.sources.includes(source)) row.sources.push(source);
      if (usage.provider && !row.provider.split(", ").includes(usage.provider)) {
        row.provider = row.provider ? `${row.provider}, ${usage.provider}` : usage.provider;
      }
      row.cost += usage.cost;
      row.input += usage.input;
      row.output += usage.output;
      row.cacheRead += usage.cacheRead;
      row.cacheWrite += usage.cacheWrite;
      row.messages += usage.messages;
      row.tokens += tokensOf(usage);
      if (!countedKeys.has(key)) row.sessions++;
      countedKeys.add(key);
    }
  }

  const models = [...byModel.values()].sort((left, right) => right.cost - left.cost || right.tokens - left.tokens);
  return { totals, models };
}

export function buildBuckets(
  records: UsageRecord[],
  range: Range,
  grouping: Grouping,
  start: Date,
  end: Date,
  metric: "cost" | "tokens",
  mergeProviders: boolean,
  modelAliases?: ModelAliases,
): Bucket[] {
  const unit = bucketUnit(range, grouping);
  const buckets: Bucket[] = [];
  for (let cursor = startOf(unit, start); cursor < end; cursor = add(unit, cursor, 1)) {
    buckets.push({ start: cursor, ...bucketLabels(unit, range, cursor), valuesByModel: new Map(), total: 0 });
  }

  for (const record of records) {
    let index = buckets.length - 1;
    while (index > 0 && buckets[index].start.getTime() > record.created) index--;
    const bucket = buckets[index];
    for (const usage of record.models) {
      const value = metric === "cost" ? usage.cost : tokensOf(usage);
      const model = canonicalModel(usage.model, modelAliases);
      const key = modelKey(usage.provider, model, mergeProviders);
      bucket.valuesByModel.set(key, (bucket.valuesByModel.get(key) ?? 0) + value);
      bucket.total += value;
    }
  }
  return buckets;
}

/** Rounds up so the axis quarter lines also land on round values. */
export function niceMax(value: number): number {
  if (value <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 4, 6, 8, 10].find((candidate) => candidate * magnitude >= value) ?? 10;
  return step * magnitude;
}
