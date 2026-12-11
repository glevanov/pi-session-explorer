import { createEffect, createMemo, createProjection, createSignal, For, onSettled, Show } from "solid-js";
import type { FolderInfo, SessionSummary } from "../shared/types.ts";
import { dayBucket, formatCost, formatRelative } from "./format.ts";

interface Props {
  folder?: FolderInfo;
  sessions: SessionSummary[];
  loading: boolean;
  selected?: string;
  onSelect: (file: string) => void;
}

export function SessionList(props: Props) {
  const [query, setQuery] = createSignal("");
  const [showSubagents, setShowSubagents] = createSignal(false);
  let listEl!: HTMLDivElement;

  const subagentCount = createMemo(() => props.sessions.filter((s) => s.isSubagent).length);
  const totalCost = createMemo(() => props.sessions.reduce((sum, s) => sum + s.cost, 0));
  const childCost = createMemo(() => {
    const m = new Map<string, number>();
    for (const s of props.sessions) if (s.parentSession) m.set(s.parentSession, (m.get(s.parentSession) ?? 0) + s.cost);
    return m;
  });

  // A selected subagent run stays visible even when subagents are hidden. Only depends on the
  // selection when that matters, so selecting an ordinary session doesn't re-filter the list.
  const pinned = createMemo(() => {
    if (showSubagents()) return undefined;
    const sel = props.selected;
    return props.sessions.find((s) => s.file === sel)?.isSubagent ? sel : undefined;
  });

  // Per-file selection map: a selection change only touches the two rows that flip,
  // instead of every row comparing itself against the selected id.
  const isSelected = createProjection<Record<string, boolean>>((draft) => {
    for (const k of Object.keys(draft)) delete draft[k];
    if (props.selected) draft[props.selected] = true;
  }, {});

  const shown = createMemo(() => {
    const q = query().trim().toLowerCase();
    const pin = pinned();
    return props.sessions.filter(
      (s) =>
        (showSubagents() || !s.isSubagent || s.file === pin) &&
        (!q || s.title.toLowerCase().includes(q) || s.models.some((m) => m.toLowerCase().includes(q))),
    );
  });

  /** Rows with a day heading on the first session of each day. */
  const rows = createMemo(() => {
    let last = "";
    return shown().map((s) => {
      const bucket = dayBucket(s.modified);
      const heading = bucket !== last ? bucket : undefined;
      last = bucket;
      return { s, heading, sub: Math.max(childCost().get(s.file) ?? 0, s.nestedCost) };
    });
  });

  // Clear the search when switching folders.
  createEffect(
    () => props.folder?.id,
    () => {
      setQuery("");
    },
    { defer: true },
  );

  // Keep the selected session in view.
  createEffect(
    () => ({ selected: props.selected, count: shown().length }),
    () => {
      listEl.querySelector(".session.active")?.scrollIntoView({ block: "nearest" });
    },
  );

  // Keyboard navigation through the visible list.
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
      <header class="list-header">
        <div class="list-title">
          <h2 title={props.folder?.path}>{props.folder?.label.split("/").pop() ?? "…"}</h2>
          <Show when={props.loading}>
            <span class="spinner" />
          </Show>
        </div>
        <div class="list-sub">
          {props.sessions.length - subagentCount()} sessions · {formatCost(totalCost())} total
        </div>
        <div class="search">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" stroke-linecap="round" />
          </svg>
          <input placeholder="Search sessions" value={query()} onInput={(e) => setQuery(e.currentTarget.value)} />
        </div>
        <Show when={subagentCount() > 0}>
          <label class="toggle">
            <input
              type="checkbox"
              checked={showSubagents()}
              onChange={(e) => setShowSubagents(e.currentTarget.checked)}
            />
            <span class="switch" />
            Show subagent runs <span class="muted">({subagentCount()})</span>
          </label>
        </Show>
      </header>

      <div class="session-list" ref={listEl}>
        <Show when={!props.loading && shown().length === 0}>
          <div class="muted pad">No sessions</div>
        </Show>
        <For each={rows()} keyed={(r) => r.s.file}>
          {(row) => (
            <div>
              <Show when={row().heading}>
                <div class="bucket">{row().heading}</div>
              </Show>
              <button
                class={["session", { active: !!isSelected[row().s.file], subagent: row().s.isSubagent }]}
                onClick={() => props.onSelect(row().s.file)}
              >
                <div class="session-title">
                  <Show when={row().s.isSubagent}>
                    <span class="tag">{row().s.name?.split("-")[1] ?? "subagent"}</span>
                  </Show>
                  {row().s.title}
                </div>
                <div class="session-meta">
                  <span class="model">{row().s.models[0] ?? "—"}</span>
                  <Show when={row().s.models.length > 1}>
                    <span class="muted">+{row().s.models.length - 1}</span>
                  </Show>
                  <span class="dot" />
                  <span title={row().sub ? `+${formatCost(row().sub)} in subagents` : undefined}>
                    {formatCost(row().s.cost)}
                    <Show when={row().sub}>
                      <span class="muted"> +{formatCost(row().sub)}</span>
                    </Show>
                  </span>
                  <span class="dot" />
                  <span>{row().s.userMessages} msg</span>
                  <span class="spacer" />
                  <span class="muted">{formatRelative(row().s.modified)}</span>
                </div>
              </button>
            </div>
          )}
        </For>
      </div>
    </>
  );
}
