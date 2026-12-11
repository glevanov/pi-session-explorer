import { createMemo, createSignal, For, Show } from "solid-js";
import type { FolderInfo } from "../shared/types.ts";
import { formatRelative } from "./format.ts";
import styles from "./FolderList.module.css";
import shared from "./Shared.module.css";

export function FolderList(props: { folders: FolderInfo[]; selected?: string; onSelect: (id: string) => void }) {
  const [query, setQuery] = createSignal("");
  const shown = createMemo(() => props.folders.filter((f) => f.label.toLowerCase().includes(query().toLowerCase())));

  return (
    <>
      <Show when={props.folders.length > 8}>
        <div class={[shared.search, shared.compactSearch]}>
          <input placeholder="Filter folders" value={query()} onInput={(e) => setQuery(e.currentTarget.value)} />
        </div>
      </Show>
      <nav class={styles.folderList}>
        <For each={shown()} keyed={(f) => f.id}>
          {(f) => {
            const name = createMemo(() => f().label.split("/").pop() || f().label);
            const parent = createMemo(() => f().label.split("/").slice(0, -1).join("/") || (f().label === "~" ? "home" : "/"));
            return (
              <button
                class={[styles.folder, { [styles.active]: f().id === props.selected }]}
                onClick={() => props.onSelect(f().id)}
                title={f().path}
              >
                <svg class={styles.folderIcon} viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                  <path d="M3 6.5A2.5 2.5 0 0 1 5.5 4h3.6a2 2 0 0 1 1.4.6L12 6h6.5A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z" />
                </svg>
                <span class={styles.folderText}>
                  <span class={styles.folderName}>{name()}</span>
                  <span class={styles.folderParent}>{parent()}</span>
                </span>
                <span class={styles.folderMeta}>
                  <span class={styles.count}>{f().sessionCount}</span>
                  <span class={styles.when}>{formatRelative(f().lastModified)}</span>
                </span>
              </button>
            );
          }}
        </For>
      </nav>
    </>
  );
}
