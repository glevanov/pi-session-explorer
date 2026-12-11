import { useEffect, useRef, useState } from "react";
import type { Block, Item, SessionDetail, ToolCallInfo } from "../shared/types.ts";
import { formatBytes, formatCost, formatDateTime, formatDuration, formatTime, formatTokens } from "./format.ts";
import { Markdown } from "./Markdown.tsx";

interface Props {
  detail?: SessionDetail;
  loading: boolean;
  error?: string;
  onOpen: (file: string) => void;
}

export function Conversation({ detail, loading, error, onOpen }: Props) {
  const [showTools, setShowTools] = useState(() => localStorage.getItem("showTools") === "1");
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    localStorage.setItem("showTools", showTools ? "1" : "0");
  }, [showTools]);
  useEffect(() => {
    // Note: braces matter — scrollTo() returns a Promise in recent Chrome, which React would treat as a cleanup fn.
    scrollRef.current?.scrollTo({ top: 0 });
  }, [detail?.summary.file]);

  if (error) return <div className="empty-state error">{error}</div>;
  if (!detail) return <div className="empty-state">{loading && <span className="spinner big" />}</div>;

  const s = detail.summary;
  const childCost = Math.max(
    detail.children.reduce((sum, c) => sum + c.cost, 0),
    s.nestedCost,
  );

  return (
    <div className={`conversation-wrap ${loading ? "is-loading" : ""}`}>
      <div className="conversation-scroll" ref={scrollRef}>
        <header className="session-header">
          <div className="crumbs">
            {detail.parent && (
              <button className="link" onClick={() => onOpen(detail.parent!.file)}>
                ← {truncate(detail.parent.title, 60)}
              </button>
            )}
          </div>
          <h1>{s.name && !s.isSubagent ? s.name : truncate(s.title, 160)}</h1>
          <div className="header-row">
            <span className="muted">{formatDateTime(s.created)}</span>
            <span className="dot" />
            <span className="muted">{detail.cwd.replace(/^\/(Users|home)\/[^/]+/, "~")}</span>
            <span className="spacer" />
            <CopyButton label="Copy resume command" text={`pi --session ${detail.absPath}`} />
            <CopyButton label="Copy path" text={detail.absPath} />
          </div>

          <div className="stats">
            <Stat label="Cost" value={formatCost(s.cost)} sub={childCost > 0 ? `+${formatCost(childCost)} in subagents` : undefined} />
            <Stat label="Duration" value={formatDuration(detail.durationMs)} />
            <Stat label="Messages" value={`${s.userMessages} / ${s.assistantMessages}`} sub="user / assistant" />
            <Stat label="Tool calls" value={String(s.toolCalls)} />
            <Stat
              label="Tokens"
              value={formatTokens(detail.tokens.input + detail.tokens.output + detail.tokens.cacheRead + detail.tokens.cacheWrite)}
              sub={`${formatTokens(detail.tokens.output)} out · ${formatTokens(detail.tokens.cacheRead)} cached`}
            />
            <Stat label="Size" value={formatBytes(s.size)} sub={detail.branches ? `${detail.branches} branch points` : undefined} />
          </div>

          {detail.modelUsage.length > 0 && (
            <div className="models">
              {detail.modelUsage.map((m) => (
                <span className="model-chip" key={m.provider + m.model} title={`${m.provider}/${m.model}`}>
                  <span className="provider">{m.provider}</span>
                  {m.model}
                  <span className="muted">
                    {m.messages}× · {formatCost(m.cost)}
                  </span>
                </span>
              ))}
              {detail.thinkingLevels.length > 0 && (
                <span className="model-chip subtle">thinking: {detail.thinkingLevels.join(" → ")}</span>
              )}
            </div>
          )}

          {detail.children.length > 0 && (
            <details className="children">
              <summary>
                {detail.children.length} subagent / forked session{detail.children.length > 1 ? "s" : ""}
                <span className="muted"> · {formatCost(childCost)}</span>
              </summary>
              <div className="children-list">
                {detail.children.map((c) => (
                  <button key={c.file} className="child" onClick={() => onOpen(c.file)}>
                    <span className="tag">{c.name?.split("-")[1] ?? (c.isSubagent ? "subagent" : "fork")}</span>
                    <span className="child-title">{c.title}</span>
                    <span className="muted">{c.models[0]}</span>
                    <span>{formatCost(c.cost)}</span>
                  </button>
                ))}
              </div>
            </details>
          )}
        </header>

        <div className="toolbar">
          <label className="toggle">
            <input type="checkbox" checked={showTools} onChange={(e) => setShowTools(e.target.checked)} />
            <span className="switch" />
            Show tool calls
          </label>
        </div>

        <div className="messages">
          {detail.items.length === 0 && <div className="muted pad">No messages</div>}
          {groupItems(detail.items).map((g) =>
            Array.isArray(g) ? (
              <details key={g[0].id} className="note-group">
                <summary>
                  <span className="tool-dot" />
                  {g.length} extension event{g.length > 1 ? "s" : ""}
                  <span className="muted">· {[...new Set(g.map((n) => n.label))].join(", ")}</span>
                </summary>
                <div className="note-group-body">
                  {g.map((n) => (
                    <ItemView key={n.id} item={n} showTools={showTools} />
                  ))}
                </div>
              </details>
            ) : (
              <ItemView key={g.id} item={g} showTools={showTools} />
            ),
          )}
        </div>
      </div>
    </div>
  );
}

function ItemView({ item, showTools }: { item: Item; showTools: boolean }) {
  if (item.kind === "user") {
    return (
      <div className="msg user">
        <div className="bubble">
          <Markdown text={item.text} />
          {item.images > 0 && <div className="muted small">📎 {item.images} image{item.images > 1 ? "s" : ""}</div>}
        </div>
        <div className="msg-meta">{formatTime(item.ts)}</div>
      </div>
    );
  }

  if (item.kind === "note") {
    return (
      <details className={`note ${item.tone ?? ""}`}>
        <summary>
          <span className="note-label">{item.label}</span>
          <span className="note-preview">{firstLine(item.text)}</span>
          <span className="muted">{formatTime(item.ts)}</span>
        </summary>
        <Markdown text={item.text} className="note-body" />
      </details>
    );
  }

  const groups = groupBlocks(item.blocks, showTools);
  return (
    <div className="msg assistant">
      <div className="avatar">π</div>
      <div className="assistant-body">
        {groups.map((g, i) =>
          g.type === "text" ? (
            <Markdown key={i} text={g.text} />
          ) : showTools ? (
            <ToolCalls key={i} calls={g.calls} />
          ) : (
            <div key={i} className="tool-summary" title={g.calls.map((c) => c.name).join(", ")}>
              <span className="tool-dot" />
              {g.calls.length} tool call{g.calls.length > 1 ? "s" : ""}
              {g.calls.some((c) => c.isError) && <span className="err-badge">error</span>}
            </div>
          ),
        )}
        {item.error && <div className="error-box">{item.error}</div>}
        <div className="msg-meta">
          {formatTime(item.ts)}
          <span className="dot" />
          {item.models.join(", ")}
          {item.cost > 0 && (
            <>
              <span className="dot" />
              {formatCost(item.cost)}
            </>
          )}
          {item.durationMs !== undefined && item.durationMs > 1000 && (
            <>
              <span className="dot" />
              {formatDuration(item.durationMs)}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

type Note = Extract<Item, { kind: "note" }>;

/** Collapse runs of minor notes (extension messages, model switches) into groups. */
function groupItems(items: Item[]): (Item | Note[])[] {
  const out: (Item | Note[])[] = [];
  for (const item of items) {
    const last = out.at(-1);
    if (item.kind === "note" && item.minor) {
      if (Array.isArray(last)) last.push(item);
      else out.push([item]);
    } else out.push(item);
  }
  return out;
}

/** When tools are hidden, merge consecutive tool groups (they'd otherwise be split by nothing). */
function groupBlocks(blocks: Block[], showTools: boolean): Block[] {
  if (showTools) return blocks;
  const out: Block[] = [];
  for (const b of blocks) {
    const last = out.at(-1);
    if (b.type === "tools" && last?.type === "tools") out[out.length - 1] = { type: "tools", calls: [...last.calls, ...b.calls] };
    else out.push(b);
  }
  return out;
}

function ToolCalls({ calls }: { calls: ToolCallInfo[] }) {
  return (
    <div className="tool-calls">
      {calls.map((c, i) => (
        <div key={i} className={`tool-call ${c.isError ? "is-error" : ""}`}>
          <span className="tool-name">{c.name}</span>
          <code className="tool-arg">{c.summary}</code>
        </div>
      ))}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

function CopyButton({ label, text }: { label: string; text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className="chip-btn"
      title={text}
      onClick={() => {
        void navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1200);
      }}
    >
      {done ? "Copied ✓" : label}
    </button>
  );
}

function truncate(s: string, n: number) {
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

function firstLine(s: string) {
  return truncate(s.split("\n").find((l) => l.trim()) ?? "", 140);
}
