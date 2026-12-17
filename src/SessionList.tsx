import { createEffect, createMemo, createSignal, For, onSettled, Show, type Accessor } from "solid-js";
import type { FolderInfo, SessionSummary } from "../shared/types.ts";
import { dayBucket, formatCost, formatRelative, sessionTag } from "./format.ts";
import styles from "./SessionList.module.css";
import shared from "./Shared.module.css";

const PAGE_SIZE = 100;
const SKELETON_DELAY_MS = 150;
const SKELETON_WIDTHS = [82, 68, 90, 74, 62, 86, 70, 78, 65, 84];
const SORT_KEY = "sessionSort";

export type SessionLoadState = "initial" | "switching" | "refreshing" | "ready";
type Sort = "recent" | "cost";

interface SessionListRow {
  session: SessionSummary;
  heading?: string;
}

interface Props {
  folder?: FolderInfo;
  loadedFolder?: FolderInfo;
  sessions: SessionSummary[];
  loadState: SessionLoadState;
  selected?: string;
  onSelect: (file: string) => void;
}

const totalCostOf = (session: SessionSummary) => session.cost + session.subagentCost;

function useDelayedFlag(active: Accessor<boolean>, delayMs: number): Accessor<boolean> {
  const [delayed, setDelayed] = createSignal(false);
  createEffect(active, (isActive) => {
    if (!isActive) {
      setDelayed(false);
      return;
    }
    const timerId = setTimeout(() => setDelayed(true), delayMs);
    return () => clearTimeout(timerId);
  });
  return delayed;
}

function useKeyboardSessionNav(
  sessions: Accessor<SessionSummary[]>,
  selected: Accessor<string | undefined>,
  onSelect: (file: string) => void,
) {
  onSettled(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "j" && event.key !== "k") return;

      const list = sessions();
      if (list.length === 0) return;

      event.preventDefault();
      const currentIndex = list.findIndex((session) => session.file === selected());
      const step = event.key === "ArrowDown" || event.key === "j" ? 1 : -1;
      const nextIndex = currentIndex === -1 ? 0 : Math.max(0, Math.min(list.length - 1, currentIndex + step));
      onSelect(list[nextIndex].file);
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });
}

export function SessionList(props: Props) {
  const [query, setQuery] = createSignal("");
  const [showSubagents, setShowSubagents] = createSignal(false);
  const [limit, setLimit] = createSignal(PAGE_SIZE);
  const [sort, setSort] = createSignal<Sort>(localStorage.getItem(SORT_KEY) === "cost" ? "cost" : "recent");
  let listEl!: HTMLDivElement;

  const delayedLoading = useDelayedFlag(() => props.loadState !== "ready", SKELETON_DELAY_MS);
  const showSkeleton = createMemo(
    () => delayedLoading() && (props.loadState === "initial" || props.loadState === "switching"),
  );
  const holdEmpty = createMemo(() => props.loadState === "initial" && !delayedLoading());
  const displayFolder = createMemo(() =>
    props.loadState === "switching" && !showSkeleton() && props.loadedFolder ? props.loadedFolder : props.folder,
  );

  const subagentCount = createMemo(() => props.sessions.filter((session) => session.isSubagent).length);
  // Child sessions are already counted in their parent's subagentCost.
  const totalCost = createMemo(() =>
    props.sessions.reduce((sum, session) => (session.parentSession ? sum : sum + totalCostOf(session)), 0),
  );

  // Keep the selected subagent visible without re-filtering on ordinary selection changes.
  const pinnedSubagent = createMemo(() => {
    if (showSubagents()) return undefined;
    const selected = props.selected;
    return props.sessions.find((session) => session.file === selected)?.isSubagent ? selected : undefined;
  });

  const filteredSessions = createMemo(() => {
    const search = query().trim().toLowerCase();
    const pinned = pinnedSubagent();
    const visible = props.sessions.filter((session) => {
      const includeByRole = showSubagents() || !session.isSubagent || session.file === pinned;
      if (!includeByRole) return false;
      if (!search) return true;
      return (
        session.title.toLowerCase().includes(search) ||
        session.models.some((model) => model.toLowerCase().includes(search))
      );
    });
    return sort() === "cost" ? visible.sort((a, b) => totalCostOf(b) - totalCostOf(a)) : visible;
  });

  const rows = createMemo<SessionListRow[]>(() => {
    let previousBucket = "";
    const groupByDay = sort() === "recent";
    return filteredSessions()
      .slice(0, limit())
      .map((session) => {
        if (!groupByDay) return { session };
        const bucket = dayBucket(session.modified);
        const heading = bucket !== previousBucket ? bucket : undefined;
        previousBucket = bucket;
        return { session, heading };
      });
  });

  const changeSort = (next: Sort) => {
    setSort(next);
    localStorage.setItem(SORT_KEY, next);
  };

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
    () => ({ selected: props.selected, list: filteredSessions() }),
    ({ selected, list }) => {
      if (!selected) return;
      const index = list.findIndex((session) => session.file === selected);
      if (index >= limit()) setLimit(index + PAGE_SIZE);
    },
  );

  const isSelectedRendered = createMemo(() => rows().some((row) => row.session.file === props.selected));
  createEffect(
    () => ({ selected: props.selected, rendered: isSelectedRendered() }),
    () => {
      listEl.querySelector(`.${styles.session}.${styles.active}`)?.scrollIntoView({ block: "nearest" });
    },
  );

  useKeyboardSessionNav(filteredSessions, () => props.selected, props.onSelect);

  const onScroll = () => {
    const nearBottom = listEl.scrollTop + listEl.clientHeight >= listEl.scrollHeight - 400;
    if (limit() < filteredSessions().length && nearBottom) {
      setLimit((current) => current + PAGE_SIZE);
    }
  };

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
          <div class={shared.segmented} role="group" aria-label="Sort sessions">
            <For each={["recent", "cost"] as const}>
              {(option) => (
                <button
                  class={{ [shared.segmentedActive]: sort() === option }}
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
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" stroke-linecap="round" />
          </svg>
          <input placeholder="Search sessions" value={query()} onInput={(event) => setQuery(event.currentTarget.value)} />
        </div>
        <Show when={!showSkeleton() && subagentCount() > 0}>
          <label class={[shared.toggle, styles.filterToggle]}>
            <input
              type="checkbox"
              checked={showSubagents()}
              onChange={(event) => setShowSubagents(event.currentTarget.checked)}
            />
            <span class={shared.switch} />
            Show subagent runs <span class={shared.muted}>({subagentCount()})</span>
          </label>
        </Show>
      </header>

      <div
        class={[styles.sessionList, { [styles.isRefreshing]: delayedLoading() && props.loadState === "refreshing" }]}
        ref={listEl}
        onScroll={onScroll}
      >
        <Show when={!showSkeleton()} fallback={<SessionListSkeleton />}>
          <Show when={props.loadState === "ready" && filteredSessions().length === 0}>
            <div class={[shared.muted, shared.pad]}>No sessions</div>
          </Show>
          <For each={rows()} keyed={(row) => row.session.file}>
            {(row) => (
              <SessionRow
                session={row().session}
                heading={row().heading}
                active={row().session.file === props.selected}
                onSelect={props.onSelect}
              />
            )}
          </For>
        </Show>
      </div>
    </>
  );
}

function SessionRow(props: {
  session: SessionSummary;
  heading?: string;
  active: boolean;
  onSelect: (file: string) => void;
}) {
  return (
    <div>
      <Show when={props.heading}>
        <div class={styles.bucket}>{props.heading}</div>
      </Show>
      <button
        class={[styles.session, { [styles.active]: props.active, [styles.subagent]: props.session.isSubagent }]}
        onClick={() => props.onSelect(props.session.file)}
      >
        <div class={styles.sessionTitle}>
          <Show when={props.session.isSubagent}>
            <span class={shared.tag}>{sessionTag(props.session)}</span>
          </Show>
          {props.session.title}
        </div>
        <div class={styles.sessionMeta}>
          <span class={styles.model}>{props.session.models[0] ?? "—"}</span>
          <Show when={props.session.models.length > 1}>
            <span class={shared.muted}>+{props.session.models.length - 1}</span>
          </Show>
          <span class={shared.dot} />
          <span title={props.session.subagentCost ? `+${formatCost(props.session.subagentCost)} in subagents` : undefined}>
            {formatCost(props.session.cost)}
            <Show when={props.session.subagentCost}>
              <span class={shared.muted}> +{formatCost(props.session.subagentCost)}</span>
            </Show>
          </span>
          <span class={shared.dot} />
          <span>{props.session.userMessages} msg</span>
          <span class={shared.spacer} />
          <span class={shared.muted}>{formatRelative(props.session.modified)}</span>
        </div>
      </button>
    </div>
  );
}

function SessionListSkeleton() {
  return (
    <div class={styles.skeletonList} aria-hidden="true">
      <div class={[styles.skelBar, styles.skelBucket]} />
      {SKELETON_WIDTHS.map((width) => (
        <div class={styles.skelRow}>
          <div class={[styles.skelBar, styles.skelTitle]} style={{ width: `${width}%` }} />
          <div class={[styles.skelBar, styles.skelMeta]} />
        </div>
      ))}
    </div>
  );
}
