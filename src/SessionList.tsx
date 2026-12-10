import { useEffect, useMemo, useRef, useState } from "react";
import type { FolderInfo, SessionSummary } from "../shared/types.ts";
import { dayBucket, formatCost, formatRelative } from "./format.ts";

interface Props {
  folder?: FolderInfo;
  sessions: SessionSummary[];
  loading: boolean;
  selected?: string;
  onSelect: (file: string) => void;
}

export function SessionList({ folder, sessions, loading, selected, onSelect }: Props) {
  const [query, setQuery] = useState("");
  const [showSubagents, setShowSubagents] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  const subagentCount = useMemo(() => sessions.filter((s) => s.isSubagent).length, [sessions]);
  const childCost = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of sessions) if (s.parentSession) m.set(s.parentSession, (m.get(s.parentSession) ?? 0) + s.cost);
    return m;
  }, [sessions]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sessions.filter(
      (s) =>
        (showSubagents || !s.isSubagent || s.file === selected) &&
        (!q || s.title.toLowerCase().includes(q) || s.models.some((m) => m.toLowerCase().includes(q))),
    );
  }, [sessions, query, showSubagents, selected]);

  const totalCost = useMemo(() => sessions.reduce((sum, s) => sum + s.cost, 0), [sessions]);

  // Keyboard navigation through the visible list
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "j" && e.key !== "k") return;
      if (shown.length === 0) return;
      e.preventDefault();
      const idx = shown.findIndex((s) => s.file === selected);
      const down = e.key === "ArrowDown" || e.key === "j";
      const next = idx === -1 ? 0 : Math.max(0, Math.min(shown.length - 1, idx + (down ? 1 : -1)));
      onSelect(shown[next].file);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shown, selected, onSelect]);

  useEffect(() => {
    listRef.current?.querySelector(".session.active")?.scrollIntoView({ block: "nearest" });
  }, [selected, shown]);

  let lastBucket = "";

  return (
    <>
      <header className="list-header">
        <div className="list-title">
          <h2 title={folder?.path}>{folder?.label.split("/").pop() ?? "…"}</h2>
          {loading && <span className="spinner" />}
        </div>
        <div className="list-sub">
          {sessions.length - subagentCount} sessions · {formatCost(totalCost)} total
        </div>
        <div className="search">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" strokeLinecap="round" />
          </svg>
          <input placeholder="Search sessions" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        {subagentCount > 0 && (
          <label className="toggle">
            <input type="checkbox" checked={showSubagents} onChange={(e) => setShowSubagents(e.target.checked)} />
            <span className="switch" />
            Show subagent runs <span className="muted">({subagentCount})</span>
          </label>
        )}
      </header>

      <div className="session-list" ref={listRef}>
        {!loading && shown.length === 0 && <div className="muted pad">No sessions</div>}
        {shown.map((s) => {
          const bucket = dayBucket(s.modified);
          const showBucket = bucket !== lastBucket;
          lastBucket = bucket;
          const sub = Math.max(childCost.get(s.file) ?? 0, s.nestedCost);
          return (
            <div key={s.file}>
              {showBucket && <div className="bucket">{bucket}</div>}
              <button
                className={`session ${s.file === selected ? "active" : ""} ${s.isSubagent ? "subagent" : ""}`}
                onClick={() => onSelect(s.file)}
              >
                <div className="session-title">
                  {s.isSubagent && <span className="tag">{s.name?.split("-")[1] ?? "subagent"}</span>}
                  {s.title}
                </div>
                <div className="session-meta">
                  <span className="model">{s.models[0] ?? "—"}</span>
                  {s.models.length > 1 && <span className="muted">+{s.models.length - 1}</span>}
                  <span className="dot" />
                  <span title={sub ? `+${formatCost(sub)} in subagents` : undefined}>
                    {formatCost(s.cost)}
                    {sub ? <span className="muted"> +{formatCost(sub)}</span> : null}
                  </span>
                  <span className="dot" />
                  <span>{s.userMessages} msg</span>
                  <span className="spacer" />
                  <span className="muted">{formatRelative(s.modified)}</span>
                </div>
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
}
