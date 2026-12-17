import { createEffect, createSignal, For, Show } from "solid-js";
import type { SessionDetail, SessionSummary } from "../shared/types.ts";
import { DisplayItemView, groupDisplayItems } from "./MessageItems.tsx";
import { SessionHeader } from "./SessionHeader.tsx";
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
  let followBottom = false;

  createEffect(
    () => showTools(),
    (show) => localStorage.setItem("showTools", show ? "1" : "0"),
  );
  createEffect(
    () => ({ file: props.detail?.summary.file, detail: props.detail }),
    (next, previous) => {
      if (next.file !== previous?.file) scrollEl?.scrollTo({ top: 0 });
      // Wait a frame for the new messages' markdown to render.
      else if (followBottom) requestAnimationFrame(() => scrollEl?.scrollTo({ top: scrollEl.scrollHeight }));
    },
  );
  const onScroll = () => {
    if (scrollEl) followBottom = scrollEl.scrollTop + scrollEl.clientHeight >= scrollEl.scrollHeight - 40;
  };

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
            <div class={styles.conversationScroll} ref={(el) => (scrollEl = el)} onScroll={onScroll}>
              <SessionHeader detail={detail()} sessions={props.sessions} onOpen={props.onOpen} />

              <div class={styles.toolbar}>
                <label class={shared.toggle}>
                  <input
                    type="checkbox"
                    checked={showTools()}
                    onChange={(event) => setShowTools(event.currentTarget.checked)}
                  />
                  <span class={shared.switch} />
                  Show tool calls
                </label>
              </div>

              <div class={styles.messages}>
                <Show when={detail().items.length === 0}>
                  <div class={[shared.muted, shared.pad]}>No messages</div>
                </Show>
                <For each={groupDisplayItems(detail().items)} keyed={(item) => item.id}>
                  {(item) => <DisplayItemView item={item()} showTools={showTools()} />}
                </For>
              </div>
            </div>
          </div>
        )}
      </Show>
    </Show>
  );
}
