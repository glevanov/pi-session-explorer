import { Marked } from "marked";
import { createEffect, createMemo } from "solid-js";
import styles from "./Markdown.module.css";

const marked = new Marked({ gfm: true, breaks: false });

export function Markdown(props: { text: string; class?: string }) {
  // setHTML is not yet in TypeScript's DOM typings.
  let container!: HTMLDivElement & { setHTML?(html: string): void };

  // Live reloads pass equal text again; skip re-rendering it.
  const text = createMemo(() => props.text);
  createEffect(text, (markdown) => {
    if (typeof container.setHTML !== "function") {
      container.textContent = markdown;
      return;
    }

    container.setHTML(marked.parse(markdown, { async: false }));
    for (const link of container.querySelectorAll("a[href]")) {
      link.setAttribute("target", "_blank");
      link.setAttribute("rel", "noopener noreferrer");
    }
  });

  return <div class={[styles.prose, props.class]} ref={container} />;
}
