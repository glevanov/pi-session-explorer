import { createMemo, createSignal, For, Show } from "solid-js";
import type { ModelAliases, UsageRecord } from "../shared/types.ts";
import { formatCost, formatTokens } from "./format.ts";
import {
  RANGES,
  buildBuckets,
  inPeriod,
  niceMax,
  periodBounds,
  periodLabel,
  summarize,
  tokensOf,
  type Bucket,
  type Grouping,
  type ModelRow,
  type Range,
} from "./usage.ts";
import styles from "./Dashboard.module.css";
import shared from "./Shared.module.css";

type Metric = "cost" | "tokens";
type SortKey = "model" | "cost" | "tokens" | "input" | "output" | "cacheRead" | "cacheWrite" | "messages" | "sessions";

const RANGE_KEY = "usageRange";
const GROUPING_KEY = "usageGrouping";
const MERGE_KEY = "usageMergeProviders";

const RANGE_LABELS: Record<Range, string> = {
  day: "Day",
  last7: "7 days",
  week: "Week",
  last30: "30 days",
  month: "Month",
  year: "Year",
  all: "All time",
};

const PREVIOUS_LABELS: Record<Range, string> = {
  day: "previous day",
  last7: "previous 7 days",
  week: "last week",
  last30: "previous 30 days",
  month: "last month",
  year: "last year",
  all: "",
};

function stored<Value extends string>(key: string, options: readonly Value[], fallback: Value): Value {
  const value = localStorage.getItem(key) as Value | null;
  return value && options.includes(value) ? value : fallback;
}

/** Number of `--series-N` accents in styles.css. */
const ACCENTS = 14;
/** After the plain accents, reuse them mixed toward the text, then the background colour. */
const SHADES = ["", "var(--text) 40%", "var(--bg-elev) 45%"];

function seriesColor(index: number): string {
  const accent = `var(--series-${index % ACCENTS})`;
  const shade = SHADES[Math.floor(index / ACCENTS) % SHADES.length];
  return shade ? `color-mix(in oklch, ${accent}, ${shade})` : accent;
}

interface Props {
  records: UsageRecord[];
  modelAliases?: ModelAliases;
  title: string;
  subtitle: string;
  loading: boolean;
  error?: string;
}

export function Dashboard(props: Props) {
  const [range, setRange] = createSignal<Range>(stored(RANGE_KEY, RANGES, "month"));
  const [grouping, setGrouping] = createSignal<Grouping>(stored(GROUPING_KEY, ["week", "month"], "month"));
  const [offset, setOffset] = createSignal(0);
  const [metric, setMetric] = createSignal<Metric>("cost");
  const [mergeProviders, setMergeProviders] = createSignal(localStorage.getItem(MERGE_KEY) === "1");

  const earliest = createMemo(() => props.records.reduce((min, record) => Math.min(min, record.created), Date.now()));
  const bounds = createMemo(() => periodBounds(range(), offset(), grouping(), earliest()));
  const periodRecords = createMemo(() => inPeriod(props.records, bounds().start, bounds().end));
  const current = createMemo(() => summarize(periodRecords(), mergeProviders(), props.modelAliases));
  const previous = createMemo(() => {
    const { start, previousStart } = bounds();
    const records = previousStart ? inPeriod(props.records, previousStart, start) : [];
    return records.length ? summarize(records, false).totals : undefined;
  });

  // Rank by the larger of cost and token share so the biggest models get the plain accents.
  const colorIndex = createMemo(() => {
    const { models, totals } = current();
    const totalTokens = tokensOf(totals);
    const share = (model: ModelRow) =>
      Math.max(model.cost / (totals.cost || 1), model.tokens / (totalTokens || 1));
    const ranked = [...models].sort((left, right) => share(right) - share(left));
    return new Map(ranked.map((model, index) => [model.key, index]));
  });
  const colorOf = (key: string) => seriesColor(colorIndex().get(key) ?? 0);

  const buckets = createMemo(() =>
    buildBuckets(
      periodRecords(),
      range(),
      grouping(),
      bounds().start,
      bounds().end,
      metric(),
      mergeProviders(),
      props.modelAliases,
    ),
  );

  const chooseRange = (next: Range) => {
    setRange(next);
    setOffset(0);
    localStorage.setItem(RANGE_KEY, next);
  };
  const toggleMerge = (merge: boolean) => {
    setMergeProviders(merge);
    localStorage.setItem(MERGE_KEY, merge ? "1" : "0");
  };
  const chooseGrouping = (next: Grouping) => {
    setGrouping(next);
    localStorage.setItem(GROUPING_KEY, next);
  };

  const totals = () => current().totals;
  const totalTokens = () => tokensOf(totals());
  const previousCostLine = () => {
    const previousTotals = previous();
    return previousTotals ? `${formatCost(previousTotals.cost)} ${PREVIOUS_LABELS[range()]}` : "";
  };
  const modelByKey = createMemo(() => new Map(current().models.map((model) => [model.key, model])));

  return (
    <div class={styles.dashboard}>
      <header class={styles.toolbar}>
        <div>
          <h2>{props.title}</h2>
          <div class={[shared.muted, shared.small]}>{props.subtitle}</div>
        </div>
        <span class={shared.spacer} />
        <label class={shared.toggle} title="Combine the same model served by different providers">
          <input
            type="checkbox"
            checked={mergeProviders()}
            onChange={(event) => toggleMerge(event.currentTarget.checked)}
          />
          <span class={shared.switch} />
          Merge providers
        </label>
        <Segmented options={RANGES} value={range()} label={(value) => RANGE_LABELS[value]} onChange={chooseRange} />
        <div class={styles.period}>
          <Show when={range() !== "all"}>
            <button class={styles.navBtn} title="Previous" onClick={() => setOffset((value) => value - 1)}>
              ‹
            </button>
          </Show>
          <span class={styles.periodLabel}>{periodLabel(range(), bounds().start, bounds().end)}</span>
          <Show when={range() !== "all"}>
            <button
              class={styles.navBtn}
              title="Next"
              disabled={offset() >= 0}
              onClick={() => setOffset((value) => value + 1)}
            >
              ›
            </button>
          </Show>
        </div>
      </header>

      <Show when={!props.error} fallback={<div class={[shared.emptyState, shared.error]}>{props.error}</div>}>
        <Show
          when={props.records.length > 0 || !props.loading}
          fallback={
            <div class={shared.emptyState}>
              <span class={[shared.spinner, shared.big]} />
            </div>
          }
        >
          <div class={[styles.content, { [styles.isLoading]: props.loading }]}>
            <section class={styles.cards}>
              <Card
                label="Cost"
                value={formatCost(totals().cost)}
                sub={[
                  totals().subagentCost > 0 ? `incl. ${formatCost(totals().subagentCost)} subagents` : "",
                  previousCostLine(),
                ]}
              />
              <Card
                label="Tokens"
                value={formatTokens(totalTokens())}
                sub={[
                  `${formatTokens(totals().input)} in · ${formatTokens(totals().output)} out`,
                  `${formatTokens(totals().cacheRead + totals().cacheWrite)} cache`,
                ]}
              />
              <Card
                label="Sessions"
                value={String(totals().sessions)}
                sub={[totals().subagentRuns > 0 ? `+ ${totals().subagentRuns} subagent runs` : ""]}
              />
              <Card
                label="Avg / session"
                value={totals().sessions ? formatCost(totals().cost / totals().sessions) : "—"}
                sub={[totals().sessions ? `${formatTokens(totalTokens() / totals().sessions)} tokens` : ""]}
              />
            </section>

            <section class={styles.panel}>
              <div class={styles.panelHeader}>
                <h3>{metric() === "cost" ? "Spend" : "Tokens"}</h3>
                <span class={shared.spacer} />
                <Show when={range() === "year" || range() === "all"}>
                  <Segmented
                    options={["week", "month"] as const}
                    value={grouping()}
                    label={(value) => (value === "week" ? "Weekly" : "Monthly")}
                    onChange={chooseGrouping}
                  />
                </Show>
                <Segmented
                  options={["cost", "tokens"] as const}
                  value={metric()}
                  label={(value) => (value === "cost" ? "$" : "Tokens")}
                  onChange={setMetric}
                />
              </div>
              <BarChart
                buckets={buckets()}
                format={metric() === "cost" ? formatCost : formatTokens}
                colorOf={colorOf}
                modelOf={(key) => modelByKey().get(key)}
              />
            </section>

            <Show
              when={current().models.length > 0}
              fallback={<div class={[shared.muted, styles.empty]}>No usage in this period</div>}
            >
              <section class={[styles.panel, styles.splits]}>
                <Split
                  title="Cost split"
                  models={current().models}
                  value={(model) => model.cost}
                  format={formatCost}
                  colorOf={colorOf}
                />
                <Split
                  title="Token split"
                  models={current().models}
                  value={(model) => model.tokens}
                  format={formatTokens}
                  colorOf={colorOf}
                />
              </section>

              <section class={styles.panel}>
                <div class={styles.panelHeader}>
                  <h3>Models</h3>
                  <span class={[shared.muted, shared.small]}>{current().models.length}</span>
                </div>
                <ModelTable models={current().models} totalCost={totals().cost} colorOf={colorOf} />
              </section>
            </Show>
          </div>
        </Show>
      </Show>
    </div>
  );
}

function Segmented<Option extends string>(props: {
  options: readonly Option[];
  value: Option;
  label: (option: Option) => string;
  onChange: (option: Option) => void;
}) {
  return (
    <div class={shared.segmented} role="group">
      <For each={props.options}>
        {(option) => (
          <button
            class={{ [shared.segmentedActive]: props.value === option }}
            aria-pressed={props.value === option ? "true" : "false"}
            onClick={() => props.onChange(option)}
          >
            {props.label(option)}
          </button>
        )}
      </For>
    </div>
  );
}

function Card(props: { label: string; value: string; sub: string[] }) {
  return (
    <div class={styles.card}>
      <div class={styles.cardLabel}>{props.label}</div>
      <div class={styles.cardValue}>{props.value}</div>
      <For each={props.sub.filter(Boolean)}>{(line) => <div class={styles.cardSub}>{line}</div>}</For>
    </div>
  );
}

const GRID_LINES = [1, 0.75, 0.5, 0.25, 0];
const MAX_X_LABELS = 14;
const TOOLTIP_ROWS = 8;
/** Layers below this share of the axis max are merged, so gaps don't outweigh them. */
const MIN_LAYER_SHARE = 0.02;
const OTHER_COLOR = "var(--border-strong)";

function BarChart(props: {
  buckets: Bucket[];
  format: (value: number) => string;
  colorOf: (key: string) => string;
  modelOf: (key: string) => ModelRow | undefined;
}) {
  const [hovered, setHovered] = createSignal<number>();
  const max = createMemo(() => niceMax(Math.max(0, ...props.buckets.map((bucket) => bucket.total))));
  const labelEvery = createMemo(() => Math.max(1, Math.ceil(props.buckets.length / MAX_X_LABELS)));
  const hoveredBucket = createMemo(() => {
    const index = hovered();
    return index === undefined ? undefined : { index, bucket: props.buckets[index] };
  });

  // Largest first, which puts them at the bottom of each stack.
  const segments = (bucket: Bucket) =>
    [...bucket.valuesByModel.entries()]
      .filter(([, value]) => value > 0)
      .sort(([, left], [, right]) => right - left);

  const layers = (bucket: Bucket) => {
    const minimum = max() * MIN_LAYER_SHARE;
    const all = segments(bucket).map(([key, value]) => ({ value, color: props.colorOf(key), isRest: false }));
    const large = all.filter((layer) => layer.value >= minimum);
    const small = all.filter((layer) => layer.value < minimum);
    if (small.length === 0) return large;
    const rest = {
      value: small.reduce((sum, layer) => sum + layer.value, 0),
      color: OTHER_COLOR,
      isRest: true,
    };
    return [...large, rest];
  };

  return (
    <div class={styles.chart} onMouseLeave={() => setHovered(undefined)}>
      <div class={styles.yAxis}>
        <For each={GRID_LINES}>{(fraction) => <span>{props.format(max() * fraction)}</span>}</For>
      </div>
      <div class={styles.plot}>
        <div class={styles.grid}>
          <For each={GRID_LINES}>{() => <span />}</For>
        </div>
        <div class={styles.bars}>
          <For each={props.buckets}>
            {(bucket, index) => (
              <div
                class={[styles.column, { [styles.hovered]: hovered() === index() }]}
                onMouseEnter={() => setHovered(index())}
              >
                <div class={styles.stack} style={{ height: `${(bucket.total / max()) * 100}%` }}>
                  <For each={layers(bucket)}>
                    {(layer) => (
                      <span
                        class={{ [styles.rest]: layer.isRest }}
                        style={{ "flex-grow": layer.value, background: layer.color }}
                      />
                    )}
                  </For>
                </div>
              </div>
            )}
          </For>
        </div>
        <div class={styles.xAxis}>
          <For each={props.buckets}>
            {(bucket, index) => <span>{index() % labelEvery() === 0 ? bucket.label : ""}</span>}
          </For>
        </div>
        <Show when={hoveredBucket()}>
          {(hover) => {
            const position = () => `${((hover().index + 0.5) / props.buckets.length) * 100}%`;
            const rows = () => segments(hover().bucket);
            return (
              <div class={styles.tooltip} style={{ left: position(), transform: `translateX(-${position()})` }}>
                <div class={styles.tooltipTitle}>
                  {hover().bucket.title}
                  <strong>{props.format(hover().bucket.total)}</strong>
                </div>
                <For each={rows().slice(0, TOOLTIP_ROWS)}>
                  {([key, value]) => (
                    <div class={styles.tooltipRow}>
                      <span class={styles.swatch} style={{ background: props.colorOf(key) }} />
                      <span class={styles.tooltipName}>
                        {props.modelOf(key)?.model ?? key}{" "}
                        <span class={styles.provider}>{props.modelOf(key)?.provider}</span>
                      </span>
                      <span>{props.format(value)}</span>
                    </div>
                  )}
                </For>
                <Show when={rows().length > TOOLTIP_ROWS}>
                  <div class={[styles.tooltipRow, shared.muted]}>+{rows().length - TOOLTIP_ROWS} more</div>
                </Show>
              </div>
            );
          }}
        </Show>
      </div>
    </div>
  );
}

function Split(props: {
  title: string;
  models: ModelRow[];
  value: (model: ModelRow) => number;
  format: (value: number) => string;
  colorOf: (key: string) => string;
}) {
  const parts = createMemo(() => {
    const items = props.models
      .map((model) => ({ key: model.key, name: model.model, provider: model.provider, value: props.value(model) }))
      .filter((item) => item.value > 0)
      .sort((left, right) => right.value - left.value);
    return { total: items.reduce((sum, item) => sum + item.value, 0), items };
  });
  const share = (value: number) => (parts().total ? (value / parts().total) * 100 : 0);
  const formatShare = (value: number) => `${share(value).toFixed(share(value) < 10 ? 1 : 0)}%`;

  return (
    <div class={styles.split}>
      <div class={styles.panelHeader}>
        <h3>{props.title}</h3>
        <span class={[shared.muted, shared.small]}>{props.format(parts().total)}</span>
      </div>
      <div class={styles.splitBar}>
        <For each={parts().items} keyed={(item) => item.key}>
          {(item) => (
            <span
              title={`${item().name}: ${props.format(item().value)}`}
              style={{ width: `${share(item().value)}%`, background: props.colorOf(item().key) }}
            />
          )}
        </For>
      </div>
      <div class={styles.legend}>
        <For each={parts().items} keyed={(item) => item.key}>
          {(item) => (
            <div class={styles.legendItem}>
              <span class={styles.swatch} style={{ background: props.colorOf(item().key) }} />
              <span class={styles.legendName} title={item().name}>
                {item().name}
                <Show when={item().provider}>
                  <span class={styles.provider}> {item().provider}</span>
                </Show>
              </span>
              <span class={shared.muted}>{props.format(item().value)}</span>
              <span class={styles.legendShare}>{formatShare(item().value)}</span>
            </div>
          )}
        </For>
      </div>
    </div>
  );
}

const NUMBER_COLUMNS: { key: Exclude<SortKey, "model" | "cost">; label: string; format: (row: ModelRow) => string }[] = [
  { key: "tokens", label: "Tokens", format: (row) => formatTokens(row.tokens) },
  { key: "input", label: "Input", format: (row) => formatTokens(row.input) },
  { key: "output", label: "Output", format: (row) => formatTokens(row.output) },
  { key: "cacheRead", label: "Cache read", format: (row) => formatTokens(row.cacheRead) },
  { key: "cacheWrite", label: "Cache write", format: (row) => formatTokens(row.cacheWrite) },
  { key: "messages", label: "Msgs", format: (row) => row.messages.toLocaleString() },
  { key: "sessions", label: "Sessions", format: (row) => row.sessions.toLocaleString() },
];

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: "model", label: "Model" },
  { key: "cost", label: "Cost" },
  ...NUMBER_COLUMNS,
];

function ModelTable(props: { models: ModelRow[]; totalCost: number; colorOf: (key: string) => string }) {
  const [sort, setSort] = createSignal<{ key: SortKey; descending: boolean }>({ key: "cost", descending: true });
  const rows = createMemo(() => {
    const { key, descending } = sort();
    const direction = descending ? -1 : 1;
    return [...props.models].sort((left, right) =>
      key === "model" ? direction * left.model.localeCompare(right.model) : direction * (left[key] - right[key]),
    );
  });
  // Names sort A–Z first, numbers largest first.
  const toggleSort = (key: SortKey) =>
    setSort((previous) =>
      previous.key === key ? { key, descending: !previous.descending } : { key, descending: key !== "model" },
    );

  return (
    <div class={styles.tableWrap}>
      <table class={styles.table}>
        <thead>
          <tr>
            <For each={COLUMNS}>
              {(column) => (
                <th class={{ [styles.sorted]: sort().key === column.key }} onClick={() => toggleSort(column.key)}>
                  {column.label}
                  <Show when={sort().key === column.key}>{sort().descending ? " ↓" : " ↑"}</Show>
                </th>
              )}
            </For>
          </tr>
        </thead>
        <tbody>
          <For each={rows()} keyed={(row) => row.key}>
            {(row) => (
              <tr>
                <td title={row().sources.join("\n")}>
                  <div class={styles.modelCell}>
                    <span class={styles.swatch} style={{ background: props.colorOf(row().key) }} />
                    <span class={styles.modelName}>{row().model}</span>
                    <Show when={row().provider}>
                      <span class={styles.provider}>{row().provider}</span>
                    </Show>
                  </div>
                </td>
                <td>
                  <div class={styles.costCell}>
                    <span>{formatCost(row().cost)}</span>
                    <span class={styles.shareBar}>
                      <span style={{ width: `${props.totalCost ? (row().cost / props.totalCost) * 100 : 0}%` }} />
                    </span>
                  </div>
                </td>
                <For each={NUMBER_COLUMNS}>{(column) => <td>{column.format(row())}</td>}</For>
              </tr>
            )}
          </For>
        </tbody>
      </table>
    </div>
  );
}
