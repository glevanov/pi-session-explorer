import { createMemo, createSignal, For, Show } from "solid-js";
import type { SessionDetail, SessionSummary } from "../shared/types.ts";
import { prettyPath } from "../shared/paths.ts";
import {
  formatBytes,
  formatCost,
  formatDateTime,
  formatDuration,
  formatTokens,
  sessionTag,
  truncate,
} from "./format.ts";
import styles from "./Conversation.module.css";
import shared from "./Shared.module.css";

interface SessionHeaderProps {
  detail: SessionDetail;
  sessions: SessionSummary[];
  onOpen: (file: string) => void;
}

export function SessionHeader(props: SessionHeaderProps) {
  const summary = () => props.detail.summary;
  const parent = createMemo(() => props.sessions.find((session) => session.file === summary().parentSession));
  const children = createMemo(() => props.sessions.filter((session) => session.parentSession === summary().file));
  // The folder listing also counts child session files.
  const childCost = () =>
    props.sessions.find((session) => session.file === summary().file)?.subagentCost ?? summary().subagentCost;
  const tokens = () => props.detail.tokens;
  const totalTokens = () => tokens().input + tokens().output + tokens().cacheRead + tokens().cacheWrite;

  return (
    <header class={styles.sessionHeader}>
      <div class={styles.crumbs}>
        <Show when={parent()}>
          {(parentSession) => (
            <button class={styles.link} onClick={() => props.onOpen(parentSession().file)}>
              ← {truncate(parentSession().title, 60)}
            </button>
          )}
        </Show>
      </div>
      <h1>{truncate(summary().title, 160)}</h1>
      <div class={styles.headerRow}>
        <span class={shared.muted}>{formatDateTime(summary().created)}</span>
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
            value={formatCost(summary().cost)}
            sub={childCost() > 0 ? `+${formatCost(childCost())} in subagents` : undefined}
          />
          <Stat label="Duration" value={formatDuration(props.detail.durationMs)} />
          <Stat label="Messages" value={`${summary().userMessages} / ${summary().assistantMessages}`} sub="user / assistant" />
          <Stat label="Tool calls" value={String(summary().toolCalls)} />
          <Stat
            label="Tokens"
            value={formatTokens(totalTokens())}
            sub={`${formatTokens(tokens().output)} out · ${formatTokens(tokens().cacheRead)} cached`}
          />
          <Stat
            label="Size"
            value={formatBytes(summary().size)}
            sub={props.detail.branches ? `${props.detail.branches} branch points` : undefined}
          />
        </div>
      </div>

      <Show when={props.detail.modelUsage.length > 0}>
        <div class={styles.models}>
          <For each={props.detail.modelUsage} keyed={(usage) => `${usage.provider}/${usage.model}`}>
            {(usage) => (
              <span class={styles.modelChip} title={`${usage().provider}/${usage().model}`}>
                <span class={styles.provider}>{usage().provider}</span>
                {usage().model}
                <span class={shared.muted}>
                  {usage().messages}× · {formatCost(usage().cost)}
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
            <For each={children()} keyed={(child) => child.file}>
              {(child) => (
                <button class={styles.child} onClick={() => props.onOpen(child().file)}>
                  <span class={shared.tag}>{sessionTag(child())}</span>
                  <span class={styles.childTitle}>{child().title}</span>
                  <span class={[shared.muted, styles.childModel]}>{child().models[0]}</span>
                  <span>{formatCost(child().cost)}</span>
                </button>
              )}
            </For>
          </div>
        </details>
      </Show>
    </header>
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
  const [copied, setCopied] = createSignal(false);
  return (
    <button
      class={styles.chipBtn}
      title={props.text}
      onClick={() => {
        void navigator.clipboard.writeText(props.text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1200);
      }}
    >
      {copied() ? "Copied ✓" : props.label}
    </button>
  );
}
