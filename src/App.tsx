import { createMemo, createSignal, onSettled, Show } from "solid-js";
import { prettyPath } from "../shared/paths.ts";
import { api, createFetch } from "./api.ts";
import { Conversation } from "./Conversation.tsx";
import { FolderList } from "./FolderList.tsx";
import { SessionList, type SessionLoadState } from "./SessionList.tsx";
import styles from "./App.module.css";
import shared from "./Shared.module.css";

interface Route {
  folder?: string;
  session?: string;
}

function readRoute(): Route {
  const params = new URLSearchParams(location.hash.slice(1));
  return { folder: params.get("folder") ?? undefined, session: params.get("session") ?? undefined };
}

function writeRoute(route: Route) {
  const params = new URLSearchParams();
  if (route.folder) params.set("folder", route.folder);
  if (route.session) params.set("session", route.session);
  location.hash = params.toString();
}

const selectFolder = (folderId: string) => writeRoute({ folder: folderId });
const selectSession = (file: string) => writeRoute({ folder: file.split("/")[0], session: file });

export function App() {
  const [route, setRoute] = createSignal(readRoute());
  const [refreshVersion, setRefreshVersion] = createSignal(0);

  onSettled(() => {
    const onHashChange = () => setRoute(readRoute());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  });

  const foldersReq = createFetch(() => "all", api.folders, refreshVersion);
  const folderList = () => foldersReq().data?.folders ?? [];

  const activeFolderId = createMemo(
    () => route().folder ?? route().session?.split("/")[0] ?? folderList()[0]?.id,
  );
  const sessionsReq = createFetch(activeFolderId, api.sessions, refreshVersion);
  const sessionReq = createFetch(() => route().session, api.session, refreshVersion);

  const activeFolder = createMemo(() => folderList().find((folder) => folder.id === activeFolderId()));
  const loadedFolder = createMemo(() => folderList().find((folder) => folder.id === sessionsReq().key));

  const sessionLoadState = createMemo<SessionLoadState>(() => {
    const switching =
      foldersReq().loading || (!!activeFolderId() && sessionsReq().key !== activeFolderId() && !sessionsReq().error);
    if (!loadedFolder() && (switching || sessionsReq().loading)) return "initial";
    if (switching) return "switching";
    if (sessionsReq().loading) return "refreshing";
    return "ready";
  });

  const sessionsForActiveFolder = createMemo(() =>
    sessionsReq().key === activeFolderId() ? (sessionsReq().data ?? []) : [],
  );

  return (
    <div class={styles.app}>
      <aside class={[styles.pane, styles.foldersPane]}>
        <header class={styles.brand}>
          <span class={[shared.emblem, styles.logo]}>π</span>
          <div>
            <div class={styles.brandTitle}>Sessions</div>
            <div class={styles.brandSub} title={foldersReq().data?.root}>
              {prettyPath(foldersReq().data?.root ?? "…")}
            </div>
          </div>
          <button class={styles.iconBtn} title="Refresh" onClick={() => setRefreshVersion((n) => n + 1)}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
        </header>
        <FolderList folders={folderList()} selected={activeFolderId()} onSelect={selectFolder} />
      </aside>

      <section class={[styles.pane, styles.sessionsPane]}>
        <SessionList
          folder={activeFolder()}
          loadedFolder={loadedFolder()}
          sessions={sessionsReq().data ?? []}
          loadState={sessionLoadState()}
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
            detail={sessionReq().data}
            sessions={sessionsForActiveFolder()}
            loading={sessionReq().loading}
            error={sessionReq().error}
            onOpen={selectSession}
          />
        </Show>
      </main>
    </div>
  );
}
