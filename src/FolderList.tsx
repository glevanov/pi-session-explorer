import { createMemo, createSignal, For, Show } from "solid-js";
import type { FolderInfo } from "../shared/types.ts";
import { formatRelative } from "./format.ts";

export function FolderList(props: { folders: FolderInfo[]; selected?: string; onSelect: (id: string) => void }) {
  const [query, setQuery] = createSignal("");
  const shown = createMemo(() => props.folders.filter((f) => f.label.toLowerCase().includes(query().toLowerCase())));

  return (
    <>
      <Show when={props.folders.length > 8}>
        <div class="search small">
          <input placeholder="Filter folders" value={query()} onInput={(e) => setQuery(e.currentTarget.value)} />
        </div>
      </Show>
      <nav class="folder-list">
        <For each={shown()} keyed={(f) => f.id}>
          {(f) => {
            // Keyed by id: `f` is an accessor, so derive display parts in memos.
            const name = createMemo(() => f().label.split("/").pop() || f().label);
            const parent = createMemo(() => f().label.split("/").slice(0, -1).join("/") || (f().label === "~" ? "home" : "/"));
            return (
              <button
                class={["folder", { active: f().id === props.selected }]}
                onClick={() => props.onSelect(f().id)}
                title={f().path}
              >
                <svg class="folder-icon" viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                  <path d="M3 6.5A2.5 2.5 0 0 1 5.5 4h3.6a2 2 0 0 1 1.4.6L12 6h6.5A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z" />
                </svg>
                <span class="folder-text">
                  <span class="folder-name">{name()}</span>
                  <span class="folder-parent">{parent()}</span>
                </span>
                <span class="folder-meta">
                  <span class="count">{f().sessionCount}</span>
                  <span class="when">{formatRelative(f().lastModified)}</span>
                </span>
              </button>
            );
          }}
        </For>
      </nav>
    </>
  );
}
