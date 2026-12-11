import { createEffect, createMemo, createSignal, For, onSettled, Show } from "solid-js";
import type { FolderInfo, SessionSummary } from "../shared/types.ts";
import { dayBucket, formatCost, formatRelative, sessionTag } from "./format.ts";
import styles from "./SessionList.module.css";
import shared from "./Shared.module.css";

const PAGE_SIZE = 100;
const SKELETON_DELAY_MS = 150;
const SKELETON_WIDTHS = [82, 68, 90, 74, 62, 86, 70, 78, 65, 84];
const SORT_KEY = "sessionSort";

type Sort = "recent" | "cost";
const totalCostOf = (s: SessionSummary) => s.cost + s.subagentCost;

interface Props {
  folder?: FolderInfo;
  loadedFolder?: FolderInfo;
  sessions: SessionSummary[];
  loading: boolean;
  switching: boolean;
  selected?: string;
  onSelect: (file: string) => void;
}

export function SessionList(props: Props) {
  const [query, setQuery] = createSignal("");
  const [showSubagents, setShowSubagents] = createSignal(false);
  const [limit, setLimit] = createSignal(PAGE_SIZE);
  const [sort, setSort] = createSignal<Sort>(localStorage.getItem(SORT_KEY) === "cost" ? "cost" : "recent");
  const [delayedLoading, setDelayedLoading] = createSignal(false);
  let listEl!: HTMLDivElement;

  createEffect(
    () => props.loading,
    (loading) => {
      if (!loading) {
        setDelayedLoading(false);
        return;
      }
      const id = setTimeout(() => setDelayedLoading(true), SKELETON_DELAY_MS);
      return () => clearTimeout(id);
    },
  );

  const showSkeleton = createMemo(() => delayedLoading() && (props.switching || !props.loadedFolder));
  const holdEmpty = createMemo(() => props.loading && !props.loadedFolder && !delayedLoading());
  const displayFolder = createMemo(() =>
    props.switching && !showSkeleton() && props.loadedFolder ? props.loadedFolder : props.folder,
  );
  const subagentCount = createMemo(() => props.sessions.filter((s) => s.isSubagent).length);
  // Child sessions are already counted in their parent's subagentCost.
  const totalCost = createMemo(() =>
    props.sessions.reduce((sum, s) => (s.parentSession ? sum : sum + totalCostOf(s)), 0),
  );

  // Keep the selected subagent visible without re-filtering on ordinary selection changes.
  const pinned = createMemo(() => {
    if (showSubagents()) return undefined;
    const sel = props.selected;
    return props.sessions.find((s) => s.file === sel)?.isSubagent ? sel : undefined;
  });

  const shown = createMemo(() => {
    const q = query().trim().toLowerCase();
    const pin = pinned();
    const list = props.sessions.filter(
      (s) =>
        (showSubagents() || !s.isSubagent || s.file === pin) &&
        (!q || s.title.toLowerCase().includes(q) || s.models.some((m) => m.toLowerCase().includes(q))),
    );
    return sort() === "cost" ? list.sort((a, b) => totalCostOf(b) - totalCostOf(a)) : list;
  });

  const changeSort = (next: Sort) => {
    setSort(next);
    localStorage.setItem(SORT_KEY, next);
  };

  const rows = createMemo(() => {
    let last = "";
    const byDay = sort() === "recent";
    return shown()
      .slice(0, limit())
      .map((s) => {
        if (!byDay) return { s, heading: undefined };
        const bucket = dayBucket(s.modified);
        const heading = bucket !== last ? bucket : undefined;
        last = bucket;
        return { s, heading };
      });
  });

  createEffect(
    () => props.loadedFolder?.id,
    () => {
      setQuery("");
      listEl.scrollTop = 0;
    },
    { defer: true },
  );

  createEffect(
    () => ({ folder: props.loadedFolder?.id, query: query(), subagents: showSubagents(), sort: sort() }),
    () => {
      setLimit(PAGE_SIZE);
    },
    { defer: true },
  );

  createEffect(
    sort,
    () => {
      listEl.scrollTop = 0;
    },
    { defer: true },
  );

  createEffect(
    () => ({ selected: props.selected, list: shown() }),
    ({ selected, list }) => {
      if (!selected) return;
      const idx = list.findIndex((s) => s.file === selected);
      if (idx >= limit()) setLimit(idx + PAGE_SIZE);
    },
  );

  createEffect(
    () => ({ selected: props.selected, count: rows().length }),
    () => {
      listEl.querySelector(`.${styles.session}.${styles.active}`)?.scrollIntoView({ block: "nearest" });
    },
  );

  const onScroll = () => {
    if (limit() < shown().length && listEl.scrollTop + listEl.clientHeight >= listEl.scrollHeight - 400) {
      setLimit((n) => n + PAGE_SIZE);
    }
  };

  onSettled(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "j" && e.key !== "k") return;
      const list = shown();
      if (list.length === 0) return;
      e.preventDefault();
      const idx = list.findIndex((s) => s.file === props.selected);
      const down = e.key === "ArrowDown" || e.key === "j";
      const next = idx === -1 ? 0 : Math.max(0, Math.min(list.length - 1, idx + (down ? 1 : -1)));
      props.onSelect(list[next].file);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <>
      <header class={styles.listHeader}>
        <div class={styles.listTitle}>
          <h2 title={displayFolder()?.path}>{displayFolder()?.label.split("/").pop() ?? "…"}</h2>
        </div>
        <div class={styles.listSub}>
          <Show
            when={!showSkeleton()}
            fallback={<span class={[styles.skelBar, styles.skelSub]} aria-label="Loading sessions" />}
          >
            <Show when={!holdEmpty()} fallback={"\u00a0"}>
              {props.sessions.length - subagentCount()} sessions · {formatCost(totalCost())} total
            </Show>
          </Show>
          <span class={shared.spacer} />
          <div class={styles.sortToggle} role="group" aria-label="Sort sessions">
            <For each={["recent", "cost"] as const}>
              {(option) => (
                <button
                  class={{ [styles.sortActive]: sort() === option }}
                  aria-pressed={sort() === option ? "true" : "false"}
                  onClick={() => changeSort(option)}
                >
                  {option === "recent" ? "Recent" : "Cost"}
                </button>
              )}
            </For>
          </div>
        </div>
        <div class={shared.search}>
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" stroke-linecap="round" />
          </svg>
          <input placeholder="Search sessions" value={query()} onInput={(e) => setQuery(e.currentTarget.value)} />
        </div>
        <Show when={!showSkeleton() && subagentCount() > 0}>
          <label class={[shared.toggle, styles.filterToggle]}>
            <input
              type="checkbox"
              checked={showSubagents()}
              onChange={(e) => setShowSubagents(e.currentTarget.checked)}
            />
            <span class={shared.switch} />
            Show subagent runs <span class={shared.muted}>({subagentCount()})</span>
          </label>
        </Show>
      </header>

      <div
        class={[styles.sessionList, { [styles.isRefreshing]: delayedLoading() && !props.switching }]}
        ref={listEl}
        onScroll={onScroll}
      >
        <Show
          when={!showSkeleton()}
          fallback={
            <div class={styles.skeletonList} aria-hidden="true">
              <div class={[styles.skelBar, styles.skelBucket]} />
              {SKELETON_WIDTHS.map((width) => (
                <div class={styles.skelRow}>
                  <div class={[styles.skelBar, styles.skelTitle]} style={{ width: `${width}%` }} />
                  <div class={[styles.skelBar, styles.skelMeta]} />
                </div>
              ))}
            </div>
          }
        >
          <Show when={!props.loading && shown().length === 0}>
            <div class={[shared.muted, shared.pad]}>No sessions</div>
          </Show>
          <For each={rows()} keyed={(r) => r.s.file}>
            {(row) => (
              <div>
                <Show when={row().heading}>
                  <div class={styles.bucket}>{row().heading}</div>
                </Show>
                <button
                  class={[styles.session, { [styles.active]: row().s.file === props.selected, [styles.subagent]: row().s.isSubagent }]}
                  onClick={() => props.onSelect(row().s.file)}
                >
                  <div class={styles.sessionTitle}>
                    <Show when={row().s.isSubagent}>
                      <span class={shared.tag}>{sessionTag(row().s)}</span>
                    </Show>
                    {row().s.title}
                  </div>
                  <div class={styles.sessionMeta}>
                    <span class={styles.model}>{row().s.models[0] ?? "—"}</span>
                    <Show when={row().s.models.length > 1}>
                      <span class={shared.muted}>+{row().s.models.length - 1}</span>
                    </Show>
                    <span class={shared.dot} />
                    <span title={row().s.subagentCost ? `+${formatCost(row().s.subagentCost)} in subagents` : undefined}>
                      {formatCost(row().s.cost)}
                      <Show when={row().s.subagentCost}>
                        <span class={shared.muted}> +{formatCost(row().s.subagentCost)}</span>
                      </Show>
                    </span>
                    <span class={shared.dot} />
                    <span>{row().s.userMessages} msg</span>
                    <span class={shared.spacer} />
                    <span class={shared.muted}>{formatRelative(row().s.modified)}</span>
                  </div>
                </button>
              </div>
            )}
          </For>
        </Show>
      </div>
    </>
  );
}
