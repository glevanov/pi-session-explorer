import { createMemo, createSignal, For, Show } from "solid-js";
import type { FolderInfo } from "../shared/types.ts";
import { formatRelative } from "./format.ts";
import styles from "./FolderList.module.css";
import shared from "./Shared.module.css";

function splitFolderLabel(label: string): { name: string; parent: string } {
  const parts = label.split("/");
  const name = parts.at(-1) || label;
  const parent = parts.slice(0, -1).join("/") || (label === "~" ? "home" : "/");
  return { name, parent };
}

interface Props {
  folders: FolderInfo[];
  selected?: string;
  onSelect: (id: string) => void;
  /** Show an "All folders" entry, selected when `selected` is empty. */
  showAll?: boolean;
}

export function FolderList(props: Props) {
  const [query, setQuery] = createSignal("");
  const filteredFolders = createMemo(() => {
    const search = query().toLowerCase();
    return props.folders.filter((folder) => folder.label.toLowerCase().includes(search));
  });

  return (
    <>
      <Show when={props.folders.length > 8}>
        <div class={[shared.search, shared.compactSearch]}>
          <input placeholder="Filter folders" value={query()} onInput={(event) => setQuery(event.currentTarget.value)} />
        </div>
      </Show>
      <nav class={styles.folderList}>
        <Show when={props.showAll}>
          <button class={[styles.folder, { [styles.active]: !props.selected }]} onClick={() => props.onSelect("")}>
            <svg class={styles.folderIcon} viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
              <path d="M4 4h7v7H4zm9 0h7v7h-7zM4 13h7v7H4zm9 0h7v7h-7z" />
            </svg>
            <span class={styles.folderText}>
              <span class={styles.folderName}>All folders</span>
            </span>
            <span class={styles.folderMeta}>
              <span class={styles.count}>{props.folders.reduce((sum, folder) => sum + folder.sessionCount, 0)}</span>
            </span>
          </button>
        </Show>
        <For each={filteredFolders()} keyed={(folder) => folder.id}>
          {(folder) => {
            const labelParts = createMemo(() => splitFolderLabel(folder().label));
            return (
              <button
                class={[styles.folder, { [styles.active]: folder().id === props.selected }]}
                onClick={() => props.onSelect(folder().id)}
                title={folder().path}
              >
                <svg class={styles.folderIcon} viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                  <path d="M3 6.5A2.5 2.5 0 0 1 5.5 4h3.6a2 2 0 0 1 1.4.6L12 6h6.5A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z" />
                </svg>
                <span class={styles.folderText}>
                  <span class={styles.folderName}>{labelParts().name}</span>
                  <span class={styles.folderParent}>{labelParts().parent}</span>
                </span>
                <span class={styles.folderMeta}>
                  <span class={styles.count}>{folder().sessionCount}</span>
                  <span class={styles.when}>{formatRelative(folder().lastModified)}</span>
                </span>
              </button>
            );
          }}
        </For>
      </nav>
    </>
  );
}
