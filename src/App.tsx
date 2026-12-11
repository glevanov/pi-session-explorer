import { createMemo, createSignal, onSettled, Show } from "solid-js";
import { prettyPath } from "../shared/paths.ts";
import { api, createFetch } from "./api.ts";
import { Conversation } from "./Conversation.tsx";
import { FolderList } from "./FolderList.tsx";
import { SessionList } from "./SessionList.tsx";
import styles from "./App.module.css";
import shared from "./Shared.module.css";

interface Route {
  folder?: string;
  session?: string;
}

function readRoute(): Route {
  const p = new URLSearchParams(location.hash.slice(1));
  return { folder: p.get("folder") ?? undefined, session: p.get("session") ?? undefined };
}

function writeRoute(r: Route) {
  const p = new URLSearchParams();
  if (r.folder) p.set("folder", r.folder);
  if (r.session) p.set("session", r.session);
  location.hash = p.toString();
}

const selectFolder = (id: string) => writeRoute({ folder: id });
const selectSession = (file: string) => writeRoute({ folder: file.split("/")[0], session: file });

export function App() {
  const [route, setRoute] = createSignal(readRoute());
  const [version, setVersion] = createSignal(0);

  onSettled(() => {
    const onHash = () => setRoute(readRoute());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  });

  const folders = createFetch(() => "all", api.folders, version);
  const folder = createMemo(() => route().folder ?? route().session?.split("/")[0] ?? folders().data?.folders[0]?.id);
  const sessions = createFetch(folder, api.sessions, version);
  const session = createFetch(() => route().session, api.session, version);
  const currentFolder = createMemo(() => folders().data?.folders.find((f) => f.id === folder()));
  const loadedFolder = createMemo(() => folders().data?.folders.find((f) => f.id === sessions().key));
  const sessionsSwitching = createMemo(
    () => folders().loading || (!!folder() && sessions().key !== folder() && !sessions().error),
  );
  const sessionsLoading = createMemo(() => sessionsSwitching() || sessions().loading);
  const sessionsForFolder = createMemo(() => (sessions().key === folder() ? (sessions().data ?? []) : []));

  return (
    <div class={styles.app}>
      <aside class={[styles.pane, styles.foldersPane]}>
        <header class={styles.brand}>
          <span class={[shared.emblem, styles.logo]}>π</span>
          <div>
            <div class={styles.brandTitle}>Sessions</div>
            <div class={styles.brandSub} title={folders().data?.root}>
              {prettyPath(folders().data?.root ?? "…")}
            </div>
          </div>
          <button class={styles.iconBtn} title="Refresh" onClick={() => setVersion((n) => n + 1)}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
        </header>
        <FolderList folders={folders().data?.folders ?? []} selected={folder()} onSelect={selectFolder} />
      </aside>

      <section class={[styles.pane, styles.sessionsPane]}>
        <SessionList
          folder={currentFolder()}
          loadedFolder={loadedFolder()}
          sessions={sessions().data ?? []}
          loading={sessionsLoading()}
          switching={sessionsSwitching()}
          selected={route().session}
          onSelect={selectSession}
        />
      </section>

      <main class={[styles.pane, styles.mainPane]}>
        <Show
          when={route().session}
          fallback={
            <div class={shared.emptyState}>
              <div class={[shared.emblem, styles.emptyLogo]}>π</div>
              <p>Select a session to read the conversation</p>
              <p class={styles.hint}>
                <kbd>↑</kbd> <kbd>↓</kbd> to move through sessions
              </p>
            </div>
          }
        >
          <Conversation
            detail={session().data}
            sessions={sessionsForFolder()}
            loading={session().loading}
            error={session().error}
            onOpen={selectSession}
          />
        </Show>
      </main>
    </div>
  );
}
