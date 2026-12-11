import { createEffect, createMemo, createSignal, For, Match, Show, Switch } from "solid-js";
import type { Block, Item, SessionDetail, ToolCallInfo } from "../shared/types.ts";
import { formatBytes, formatCost, formatDateTime, formatDuration, formatTime, formatTokens } from "./format.ts";
import { Markdown } from "./Markdown.tsx";

interface Props {
  detail?: SessionDetail;
  loading: boolean;
  error?: string;
  onOpen: (file: string) => void;
}

export function Conversation(props: Props) {
  const [showTools, setShowTools] = createSignal(localStorage.getItem("showTools") === "1");
  let scrollEl: HTMLDivElement | undefined;

  createEffect(
    () => showTools(),
    (show) => localStorage.setItem("showTools", show ? "1" : "0"),
  );
  createEffect(
    () => props.detail?.summary.file,
    () => {
      scrollEl?.scrollTo({ top: 0 });
    },
  );

  return (
    <Show when={!props.error} fallback={<div class="empty-state error">{props.error}</div>}>
      <Show
        when={props.detail}
        fallback={
          <div class="empty-state">
            <Show when={props.loading}>
              <span class="spinner big" />
            </Show>
          </div>
        }
      >
        {(detail) => (
          <div class={["conversation-wrap", { "is-loading": props.loading }]}>
            <div class="conversation-scroll" ref={(el) => (scrollEl = el)}>
              <SessionHeader detail={detail()} onOpen={props.onOpen} />

              <div class="toolbar">
                <label class="toggle">
                  <input
                    type="checkbox"
                    checked={showTools()}
                    onChange={(e) => setShowTools(e.currentTarget.checked)}
                  />
                  <span class="switch" />
                  Show tool calls
                </label>
              </div>

              <div class="messages">
                <Show when={detail().items.length === 0}>
                  <div class="muted pad">No messages</div>
                </Show>
                <For each={groupItems(detail().items)} keyed={(g) => (Array.isArray(g) ? g[0].id : g.id)}>
                  {(g) => (
                    <Show
                      when={!Array.isArray(g())}
                      fallback={<NoteGroup notes={g() as Note[]} showTools={showTools()} />}
                    >
                      <ItemView item={g() as Item} showTools={showTools()} />
                    </Show>
                  )}
                </For>
              </div>
            </div>
          </div>
        )}
      </Show>
    </Show>
  );
}

function SessionHeader(props: { detail: SessionDetail; onOpen: (file: string) => void }) {
  const s = () => props.detail.summary;
  const childCost = createMemo(() =>
    Math.max(
      props.detail.children.reduce((sum, c) => sum + c.cost, 0),
      props.detail.summary.nestedCost,
    ),
  );
  const tokens = () => props.detail.tokens;

  return (
    <header class="session-header">
      <div class="crumbs">
        <Show when={props.detail.parent}>
          {(parent) => (
            <button class="link" onClick={() => props.onOpen(parent().file)}>
              ← {truncate(parent().title, 60)}
            </button>
          )}
        </Show>
      </div>
      <h1>{s().name && !s().isSubagent ? s().name : truncate(s().title, 160)}</h1>
      <div class="header-row">
        <span class="muted">{formatDateTime(s().created)}</span>
        <span class="dot" />
        <span class="muted">{props.detail.cwd.replace(/^\/(Users|home)\/[^/]+/, "~")}</span>
        <span class="spacer" />
        <CopyButton label="Copy resume command" text={`pi --session ${props.detail.absPath}`} />
        <CopyButton label="Copy path" text={props.detail.absPath} />
      </div>

      <div class="stats">
        <Stat
          label="Cost"
          value={formatCost(s().cost)}
          sub={childCost() > 0 ? `+${formatCost(childCost())} in subagents` : undefined}
        />
        <Stat label="Duration" value={formatDuration(props.detail.durationMs)} />
        <Stat label="Messages" value={`${s().userMessages} / ${s().assistantMessages}`} sub="user / assistant" />
        <Stat label="Tool calls" value={String(s().toolCalls)} />
        <Stat
          label="Tokens"
          value={formatTokens(tokens().input + tokens().output + tokens().cacheRead + tokens().cacheWrite)}
          sub={`${formatTokens(tokens().output)} out · ${formatTokens(tokens().cacheRead)} cached`}
        />
        <Stat
          label="Size"
          value={formatBytes(s().size)}
          sub={props.detail.branches ? `${props.detail.branches} branch points` : undefined}
        />
      </div>

      <Show when={props.detail.modelUsage.length > 0}>
        <div class="models">
          <For each={props.detail.modelUsage} keyed={(m) => `${m.provider}/${m.model}`}>
            {(m) => (
              <span class="model-chip" title={`${m().provider}/${m().model}`}>
                <span class="provider">{m().provider}</span>
                {m().model}
                <span class="muted">
                  {m().messages}× · {formatCost(m().cost)}
                </span>
              </span>
            )}
          </For>
          <Show when={props.detail.thinkingLevels.length > 0}>
            <span class="model-chip subtle">thinking: {props.detail.thinkingLevels.join(" → ")}</span>
          </Show>
        </div>
      </Show>

      <Show when={props.detail.children.length > 0}>
        <details class="children">
          <summary>
            {props.detail.children.length} subagent / forked session{props.detail.children.length > 1 ? "s" : ""}
            <span class="muted"> · {formatCost(childCost())}</span>
          </summary>
          <div class="children-list">
            <For each={props.detail.children} keyed={(c) => c.file}>
              {(c) => (
                <button class="child" onClick={() => props.onOpen(c().file)}>
                  <span class="tag">{c().name?.split("-")[1] ?? (c().isSubagent ? "subagent" : "fork")}</span>
                  <span class="child-title">{c().title}</span>
                  <span class="muted">{c().models[0]}</span>
                  <span>{formatCost(c().cost)}</span>
                </button>
              )}
            </For>
          </div>
        </details>
      </Show>
    </header>
  );
}

type Note = Extract<Item, { kind: "note" }>;
type Assistant = Extract<Item, { kind: "assistant" }>;

function NoteGroup(props: { notes: Note[]; showTools: boolean }) {
  return (
    <details class="note-group">
      <summary>
        <span class="tool-dot" />
        {props.notes.length} extension event{props.notes.length > 1 ? "s" : ""}
        <span class="muted">· {[...new Set(props.notes.map((n) => n.label))].join(", ")}</span>
      </summary>
      <div class="note-group-body">
        <For each={props.notes} keyed={(n) => n.id}>
          {(n) => <ItemView item={n()} showTools={props.showTools} />}
        </For>
      </div>
    </details>
  );
}

function ItemView(props: { item: Item; showTools: boolean }) {
  return (
    <Switch>
      <Match when={props.item.kind === "user" && props.item}>{(item) => <UserMessage item={item()} />}</Match>
      <Match when={props.item.kind === "note" && props.item}>{(item) => <NoteView item={item()} />}</Match>
      <Match when={props.item.kind === "assistant" && props.item}>
        {(item) => <AssistantMessage item={item()} showTools={props.showTools} />}
      </Match>
    </Switch>
  );
}

function UserMessage(props: { item: Extract<Item, { kind: "user" }> }) {
  return (
    <div class="msg user">
      <div class="bubble">
        <Markdown text={props.item.text} />
        <Show when={props.item.images > 0}>
          <div class="muted small">
            📎 {props.item.images} image{props.item.images > 1 ? "s" : ""}
          </div>
        </Show>
      </div>
      <div class="msg-meta">{formatTime(props.item.ts)}</div>
    </div>
  );
}

function NoteView(props: { item: Note }) {
  return (
    <details class={["note", props.item.tone]}>
      <summary>
        <span class="note-label">{props.item.label}</span>
        <span class="note-preview">{firstLine(props.item.text)}</span>
        <span class="muted">{formatTime(props.item.ts)}</span>
      </summary>
      <Markdown text={props.item.text} class="note-body" />
    </details>
  );
}

function AssistantMessage(props: { item: Assistant; showTools: boolean }) {
  const groups = createMemo(() => groupBlocks(props.item.blocks, props.showTools));
  return (
    <div class="msg assistant">
      <div class="avatar">π</div>
      <div class="assistant-body">
        {/* Blocks have no ids; key by position. */}
        <For each={groups()} keyed={false}>
          {(g) => (
            <Show
              when={g().type === "text" && (g() as Extract<Block, { type: "text" }>)}
              fallback={<ToolGroup calls={(g() as Extract<Block, { type: "tools" }>).calls} showTools={props.showTools} />}
            >
              {(t) => <Markdown text={t().text} />}
            </Show>
          )}
        </For>
        <Show when={props.item.error}>
          <div class="error-box">{props.item.error}</div>
        </Show>
        <div class="msg-meta">
          {formatTime(props.item.ts)}
          <span class="dot" />
          {props.item.models.join(", ")}
          <Show when={props.item.cost > 0}>
            <span class="dot" />
            {formatCost(props.item.cost)}
          </Show>
          <Show when={(props.item.durationMs ?? 0) > 1000}>
            <span class="dot" />
            {formatDuration(props.item.durationMs ?? 0)}
          </Show>
        </div>
      </div>
    </div>
  );
}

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

function ToolGroup(props: { calls: ToolCallInfo[]; showTools: boolean }) {
  return (
    <Show
      when={props.showTools}
      fallback={
        <div class="tool-summary" title={props.calls.map((c) => c.name).join(", ")}>
          <span class="tool-dot" />
          {props.calls.length} tool call{props.calls.length > 1 ? "s" : ""}
          <Show when={props.calls.some((c) => c.isError)}>
            <span class="err-badge">error</span>
          </Show>
        </div>
      }
    >
      <ToolCalls calls={props.calls} />
    </Show>
  );
}

function ToolCalls(props: { calls: ToolCallInfo[] }) {
  return (
    <div class="tool-calls">
      <For each={props.calls} keyed={false}>
        {(c) => (
          <div class={["tool-call", { "is-error": c().isError }]}>
            <span class="tool-name">{c().name}</span>
            <code class="tool-arg">{c().summary}</code>
          </div>
        )}
      </For>
    </div>
  );
}

function Stat(props: { label: string; value: string; sub?: string }) {
  return (
    <div class="stat">
      <div class="stat-label">{props.label}</div>
      <div class="stat-value">{props.value}</div>
      <Show when={props.sub}>
        <div class="stat-sub">{props.sub}</div>
      </Show>
    </div>
  );
}

function CopyButton(props: { label: string; text: string }) {
  const [done, setDone] = createSignal(false);
  return (
    <button
      class="chip-btn"
      title={props.text}
      onClick={() => {
        void navigator.clipboard.writeText(props.text);
        setDone(true);
        setTimeout(() => setDone(false), 1200);
      }}
    >
      {done() ? "Copied ✓" : props.label}
    </button>
  );
}

function truncate(s: string, n: number) {
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

function firstLine(s: string) {
  return truncate(s.split("\n").find((l) => l.trim()) ?? "", 140);
}
