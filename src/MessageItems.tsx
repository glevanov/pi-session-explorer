import { For, Match, Show, Switch } from "solid-js";
import type { Block, Item, ToolCallInfo } from "../shared/types.ts";
import { formatCost, formatDuration, formatTime, truncate } from "./format.ts";
import { Markdown } from "./Markdown.tsx";
import styles from "./Conversation.module.css";
import shared from "./Shared.module.css";

type UserItem = Extract<Item, { kind: "user" }>;
type AssistantItem = Extract<Item, { kind: "assistant" }>;
type NoteItem = Extract<Item, { kind: "note" }>;
type MarkerItem = Extract<Item, { kind: "marker" }>;

export type DisplayItem = Item | { kind: "noteGroup"; id: string; notes: NoteItem[] };

export function groupDisplayItems(items: Item[]): DisplayItem[] {
  const grouped: DisplayItem[] = [];
  for (const item of items) {
    const previous = grouped.at(-1);
    if (item.kind === "note" && item.minor) {
      if (previous?.kind === "noteGroup") {
        previous.notes.push(item);
      } else {
        grouped.push({ kind: "noteGroup", id: item.id, notes: [item] });
      }
    } else {
      grouped.push(item);
    }
  }
  return grouped;
}

export function DisplayItemView(props: { item: DisplayItem; showTools: boolean }) {
  return (
    <Switch>
      <Match when={props.item.kind === "user" && props.item}>{(item) => <UserMessage item={item()} />}</Match>
      <Match when={props.item.kind === "note" && props.item}>{(item) => <NoteView item={item()} />}</Match>
      <Match when={props.item.kind === "noteGroup" && props.item}>
        {(group) => <NoteGroup notes={group().notes} />}
      </Match>
      <Match when={props.item.kind === "marker" && props.item}>{(item) => <MarkerView item={item()} />}</Match>
      <Match when={props.item.kind === "assistant" && props.item}>
        {(item) => <AssistantMessage item={item()} showTools={props.showTools} />}
      </Match>
    </Switch>
  );
}

function UserMessage(props: { item: UserItem }) {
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

function NoteView(props: { item: NoteItem }) {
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

function NoteGroup(props: { notes: NoteItem[] }) {
  const uniqueLabels = () => [...new Set(props.notes.map((note) => note.label))].join(", ");

  return (
    <details class={styles.noteGroup}>
      <summary>
        <span class={styles.toolDot} />
        {props.notes.length} extension event{props.notes.length > 1 ? "s" : ""}
        <span class={[shared.muted, styles.noteGroupLabels]}>· {uniqueLabels()}</span>
      </summary>
      <div class={styles.noteGroupBody}>
        <For each={props.notes} keyed={(note) => note.id}>
          {(note) => <NoteView item={note()} />}
        </For>
      </div>
    </details>
  );
}

function MarkerView(props: { item: MarkerItem }) {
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

function AssistantMessage(props: { item: AssistantItem; showTools: boolean }) {
  return (
    <div class={styles.assistant}>
      <div class={[shared.emblem, styles.avatar]}>π</div>
      <div class={styles.assistantBody}>
        <For each={props.item.blocks} keyed={false}>
          {(block) => <BlockView block={block()} showTools={props.showTools} />}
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

function BlockView(props: { block: Block; showTools: boolean }) {
  return (
    <Switch>
      <Match when={props.block.type === "text" && props.block}>
        {(textBlock) => <Markdown text={textBlock().text} />}
      </Match>
      <Match when={props.block.type === "tools" && props.block}>
        {(toolsBlock) => <ToolGroup calls={toolsBlock().calls} showTools={props.showTools} />}
      </Match>
    </Switch>
  );
}

function ToolGroup(props: { calls: ToolCallInfo[]; showTools: boolean }) {
  return (
    <Show
      when={props.showTools}
      fallback={
        <div class={styles.toolSummary} title={props.calls.map((call) => call.name).join(", ")}>
          <span class={styles.toolDot} />
          <span class={styles.toolNames}>{countByName(props.calls)}</span>
          <Show when={props.calls.some((call) => call.isError)}>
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
  for (const call of calls) {
    counts.set(call.name, (counts.get(call.name) ?? 0) + 1);
  }
  return [...counts].map(([name, count]) => (count > 1 ? `${name} ×${count}` : name)).join(" · ");
}

function ToolCalls(props: { calls: ToolCallInfo[] }) {
  return (
    <div class={styles.toolCalls}>
      <For each={props.calls} keyed={false}>
        {(call) => (
          <div class={[styles.toolCall, { [styles.isError]: call().isError }]}>
            <span class={styles.toolName}>{call().name}</span>
            <code class={styles.toolArg}>{call().summary}</code>
          </div>
        )}
      </For>
    </div>
  );
}

function firstLine(text: string): string {
  const line = text.split("\n").find((entry) => entry.trim()) ?? "";
  return truncate(line, 140);
}
