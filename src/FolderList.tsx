import { useMemo, useState } from "react";
import type { FolderInfo } from "../shared/types.ts";
import { formatRelative } from "./format.ts";

export function FolderList(props: { folders: FolderInfo[]; selected?: string; onSelect: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const shown = useMemo(
    () => props.folders.filter((f) => f.label.toLowerCase().includes(query.toLowerCase())),
    [props.folders, query],
  );

  return (
    <>
      {props.folders.length > 8 && (
        <div className="search small">
          <input placeholder="Filter folders" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
      )}
      <nav className="folder-list">
        {shown.map((f) => {
          const parts = f.label.split("/");
          const name = parts.pop() || f.label;
          const parent = parts.join("/");
          return (
            <button
              key={f.id}
              className={`folder ${f.id === props.selected ? "active" : ""}`}
              onClick={() => props.onSelect(f.id)}
              title={f.path}
            >
              <svg className="folder-icon" viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                <path d="M3 6.5A2.5 2.5 0 0 1 5.5 4h3.6a2 2 0 0 1 1.4.6L12 6h6.5A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z" />
              </svg>
              <span className="folder-text">
                <span className="folder-name">{name}</span>
                <span className="folder-parent">{parent || (f.label === "~" ? "home" : "/")}</span>
              </span>
              <span className="folder-meta">
                <span className="count">{f.sessionCount}</span>
                <span className="when">{formatRelative(f.lastModified)}</span>
              </span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
