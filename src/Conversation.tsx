import { createEffect, createMemo, createSignal, For, Match, Show, Switch } from "solid-js";
import type { Block, Item, SessionDetail, SessionSummary, ToolCallInfo } from "../shared/types.ts";
import { prettyPath } from "../shared/paths.ts";
import { formatBytes, formatCost, formatDateTime, formatDuration, formatTime, formatTokens, sessionTag } from "./format.ts";
import { Markdown } from "./Markdown.tsx";
import styles from "./Conversation.module.css";
import shared from "./Shared.module.css";

interface Props {
  detail?: SessionDetail;
  /** Sessions in the same folder, used to link parent and child sessions. */
  sessions: SessionSummary[];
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
    <Show when={!props.error} fallback={<div class={[shared.emptyState, shared.error]}>{props.error}</div>}>
      <Show
        when={props.detail}
        fallback={
          <div class={shared.emptyState}>
            <Show when={props.loading}>
              <span class={[shared.spinner, shared.big]} />
            </Show>
          </div>
        }
      >
        {(detail) => (
          <div class={[styles.conversationWrap, { [styles.isLoading]: props.loading }]}>
            <div class={styles.conversationScroll} ref={(el) => (scrollEl = el)}>
              <SessionHeader detail={detail()} sessions={props.sessions} onOpen={props.onOpen} />

              <div class={styles.toolbar}>
                <label class={shared.toggle}>
                  <input
                    type="checkbox"
                    checked={showTools()}
                    onChange={(e) => setShowTools(e.currentTarget.checked)}
                  />
                  <span class={shared.switch} />
                  Show tool calls
                </label>
              </div>

              <div class={styles.messages}>
                <Show when={detail().items.length === 0}>
                  <div class={[shared.muted, shared.pad]}>No messages</div>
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

function SessionHeader(props: { detail: SessionDetail; sessions: SessionSummary[]; onOpen: (file: string) => void }) {
  const s = () => props.detail.summary;
  const parent = createMemo(() => props.sessions.find((c) => c.file === s().parentSession));
  const children = createMemo(() => props.sessions.filter((c) => c.parentSession === s().file));
  // The folder listing also counts child session files.
  const childCost = () => props.sessions.find((c) => c.file === s().file)?.subagentCost ?? s().subagentCost;
  const tokens = () => props.detail.tokens;

  return (
    <header class={styles.sessionHeader}>
      <div class={styles.crumbs}>
        <Show when={parent()}>
          {(parent) => (
            <button class={styles.link} onClick={() => props.onOpen(parent().file)}>
              ← {truncate(parent().title, 60)}
            </button>
          )}
        </Show>
      </div>
      <h1>{truncate(s().title, 160)}</h1>
      <div class={styles.headerRow}>
        <span class={shared.muted}>{formatDateTime(s().created)}</span>
        <span class={shared.dot} />
        <span class={shared.muted}>{prettyPath(props.detail.cwd)}</span>
        <span class={shared.spacer} />
        <CopyButton label="Copy resume command" text={`pi --session ${props.detail.absPath}`} />
        <CopyButton label="Copy path" text={props.detail.absPath} />
      </div>

      <div class={styles.statsWrap}>
        <div class={styles.stats}>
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
      </div>

      <Show when={props.detail.modelUsage.length > 0}>
        <div class={styles.models}>
          <For each={props.detail.modelUsage} keyed={(m) => `${m.provider}/${m.model}`}>
            {(m) => (
              <span class={styles.modelChip} title={`${m().provider}/${m().model}`}>
                <span class={styles.provider}>{m().provider}</span>
                {m().model}
                <span class={shared.muted}>
                  {m().messages}× · {formatCost(m().cost)}
                </span>
              </span>
            )}
          </For>
          <Show when={props.detail.thinkingLevels.length > 0}>
            <span class={[styles.modelChip, styles.subtle]}>thinking: {props.detail.thinkingLevels.join(" → ")}</span>
          </Show>
        </div>
      </Show>

      <Show when={children().length > 0}>
        <details class={styles.children}>
          <summary>
            {children().length} subagent / forked session{children().length > 1 ? "s" : ""}
            <span class={shared.muted}> · {formatCost(childCost())}</span>
          </summary>
          <div class={styles.childrenList}>
            <For each={children()} keyed={(c) => c.file}>
              {(c) => (
                <button class={styles.child} onClick={() => props.onOpen(c().file)}>
                  <span class={shared.tag}>{sessionTag(c())}</span>
                  <span class={styles.childTitle}>{c().title}</span>
                  <span class={[shared.muted, styles.childModel]}>{c().models[0]}</span>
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
type Marker = Extract<Item, { kind: "marker" }>;

function NoteGroup(props: { notes: Note[]; showTools: boolean }) {
  return (
    <details class={styles.noteGroup}>
      <summary>
        <span class={styles.toolDot} />
        {props.notes.length} extension event{props.notes.length > 1 ? "s" : ""}
        <span class={[shared.muted, styles.noteGroupLabels]}>· {[...new Set(props.notes.map((n) => n.label))].join(", ")}</span>
      </summary>
      <div class={styles.noteGroupBody}>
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
      <Match when={props.item.kind === "marker" && props.item}>{(item) => <MarkerView item={item()} />}</Match>
      <Match when={props.item.kind === "assistant" && props.item}>
        {(item) => <AssistantMessage item={item()} showTools={props.showTools} />}
      </Match>
    </Switch>
  );
}

function UserMessage(props: { item: Extract<Item, { kind: "user" }> }) {
  return (
    <div class={styles.user}>
      <div class={styles.bubble}>
        <Markdown text={props.item.text} />
        <Show when={props.item.images > 0}>
          <div class={[shared.muted, shared.small]}>
            📎 {props.item.images} image{props.item.images > 1 ? "s" : ""}
          </div>
        </Show>
      </div>
      <div class={styles.msgMeta}>{formatTime(props.item.ts)}</div>
    </div>
  );
}

function NoteView(props: { item: Note }) {
  return (
    <details class={[styles.note, { [styles.warn]: props.item.tone === "warn" }]}>
      <summary>
        <span class={styles.noteLabel}>{props.item.label}</span>
        <span class={styles.notePreview}>{firstLine(props.item.text)}</span>
        <span class={shared.muted}>{formatTime(props.item.ts)}</span>
      </summary>
      <Markdown text={props.item.text} class={styles.noteBody} />
    </details>
  );
}

function MarkerView(props: { item: Marker }) {
  const line = () => (
    <>
      <span class={styles.markerIcon}>{props.item.event === "model" ? "⇄" : "⇣"}</span>
      {props.item.label}
      <span class={styles.markerValue} title={props.item.title}>
        {props.item.value}
      </span>
      <span class={shared.muted}>{formatTime(props.item.ts)}</span>
    </>
  );
  return (
    <Show when={props.item.body} fallback={<div class={[styles.marker, styles[props.item.event]]}>{line()}</div>}>
      {(body) => (
        <details class={[styles.marker, styles[props.item.event]]}>
          <summary>{line()}</summary>
          <Markdown text={body()} class={styles.markerBody} />
        </details>
      )}
    </Show>
  );
}

function AssistantMessage(props: { item: Assistant; showTools: boolean }) {
  return (
    <div class={styles.assistant}>
      <div class={[shared.emblem, styles.avatar]}>π</div>
      <div class={styles.assistantBody}>
        <For each={props.item.blocks} keyed={false}>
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
          <div class={styles.errorBox}>{props.item.error}</div>
        </Show>
        <div class={styles.msgMeta}>
          {formatTime(props.item.ts)}
          <span class={shared.dot} />
          {props.item.models.join(", ")}
          <Show when={props.item.cost > 0}>
            <span class={shared.dot} />
            {formatCost(props.item.cost)}
          </Show>
          <Show when={(props.item.durationMs ?? 0) > 1000}>
            <span class={shared.dot} />
            {formatDuration(props.item.durationMs ?? 0)}
          </Show>
        </div>
      </div>
    </div>
  );
}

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

function ToolGroup(props: { calls: ToolCallInfo[]; showTools: boolean }) {
  return (
    <Show
      when={props.showTools}
      fallback={
        <div class={styles.toolSummary} title={props.calls.map((c) => c.name).join(", ")}>
          <span class={styles.toolDot} />
          <span class={styles.toolNames}>{countByName(props.calls)}</span>
          <Show when={props.calls.some((c) => c.isError)}>
            <span class={styles.errBadge}>error</span>
          </Show>
        </div>
      }
    >
      <ToolCalls calls={props.calls} />
    </Show>
  );
}

/** "read ×4 · bash ×3 · edit", in order of first use. */
function countByName(calls: ToolCallInfo[]): string {
  const counts = new Map<string, number>();
  for (const c of calls) counts.set(c.name, (counts.get(c.name) ?? 0) + 1);
  return [...counts].map(([name, n]) => (n > 1 ? `${name} ×${n}` : name)).join(" · ");
}

function ToolCalls(props: { calls: ToolCallInfo[] }) {
  return (
    <div class={styles.toolCalls}>
      <For each={props.calls} keyed={false}>
        {(c) => (
          <div class={[styles.toolCall, { [styles.isError]: c().isError }]}>
            <span class={styles.toolName}>{c().name}</span>
            <code class={styles.toolArg}>{c().summary}</code>
          </div>
        )}
      </For>
    </div>
  );
}

function Stat(props: { label: string; value: string; sub?: string }) {
  return (
    <div class={styles.stat}>
      <div class={styles.statLabel}>{props.label}</div>
      <div class={styles.statValue}>{props.value}</div>
      <Show when={props.sub}>
        <div class={styles.statSub}>{props.sub}</div>
      </Show>
    </div>
  );
}

function CopyButton(props: { label: string; text: string }) {
  const [done, setDone] = createSignal(false);
  return (
    <button
      class={styles.chipBtn}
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
