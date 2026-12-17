import { createEffect, createMemo, createSignal, For, onSettled, Show } from "solid-js";
import { prettyPath } from "../shared/paths.ts";
import { attachSubagentCosts } from "../shared/subagents.ts";
import type { SessionSummary, SessionsUpdate } from "../shared/types.ts";
import { api, createFetch } from "./api.ts";
import { Conversation } from "./Conversation.tsx";
import { Dashboard } from "./Dashboard.tsx";
import { FolderList } from "./FolderList.tsx";
import { SessionList, type SessionLoadState } from "./SessionList.tsx";
import styles from "./App.module.css";
import shared from "./Shared.module.css";

type View = "sessions" | "usage";

interface Route {
  view: View;
  folder?: string;
  session?: string;
}

function readRoute(): Route {
  const params = new URLSearchParams(location.hash.slice(1));
  const view = params.get("view");
  const isSessions = view === "sessions" || (view !== "usage" && (params.has("folder") || params.has("session")));
  return {
    view: isSessions ? "sessions" : "usage",
    folder: params.get("folder") ?? undefined,
    session: params.get("session") ?? undefined,
  };
}

function writeRoute(route: Route) {
  const params = new URLSearchParams();
  params.set("view", route.view);
  if (route.folder) params.set("folder", route.folder);
  if (route.session) params.set("session", route.session);
  location.hash = params.toString();
}

const selectSession = (file: string) => writeRoute({ view: "sessions", folder: file.split("/")[0], session: file });

const VIEWS: { view: View; label: string }[] = [
  { view: "usage", label: "Usage" },
  { view: "sessions", label: "Sessions" },
];

export function App() {
  const [route, setRoute] = createSignal(readRoute());
  const [refreshVersion, setRefreshVersion] = createSignal(0);
  const [sessionChangeVersion, setSessionChangeVersion] = createSignal(0);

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
  const isUsage = () => route().view === "usage";
  // The usage view defaults to all folders ("").
  const usageFolderId = () => (isUsage() ? (route().folder ?? "") : undefined);
  const sessionsReq = createFetch(() => (isUsage() ? undefined : activeFolderId()), api.sessions, refreshVersion);
  const usageReq = createFetch(usageFolderId, api.usage, refreshVersion);
  const sessionReq = createFetch(() => route().session, api.session, refreshVersion, sessionChangeVersion);
  const [folderSessions, setFolderSessions] = createSignal<SessionSummary[]>(() => sessionsReq().data ?? []);

  const applySessionsUpdate = (update: SessionsUpdate) => {
    const changedFiles = new Set([...update.removed, ...update.updated.map((summary) => summary.file)]);
    setFolderSessions((sessions) =>
      attachSubagentCosts([...sessions.filter((session) => !changedFiles.has(session.file)), ...update.updated]),
    );
    const openSession = route().session;
    if (openSession && changedFiles.has(openSession)) setSessionChangeVersion((version) => version + 1);
  };
  const watchedFolder = createMemo(() => sessionsReq().key);
  createEffect(watchedFolder, (folderId) => (folderId ? api.watch(folderId, applySessionsUpdate) : undefined));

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
    sessionsReq().key === activeFolderId() ? folderSessions() : [],
  );

  // Switching back to a view restores where it was.
  const lastRoute: Record<View, Route> = { sessions: { view: "sessions" }, usage: { view: "usage" } };
  const switchView = (view: View) => {
    lastRoute[route().view] = route();
    writeRoute(lastRoute[view]);
  };
  const usageScope = () => {
    const folderId = usageFolderId();
    if (!folderId) return { title: "All folders", subtitle: `${folderList().length} folders` };
    const folder = folderList().find((candidate) => candidate.id === folderId);
    return { title: folder?.label.split("/").pop() ?? "…", subtitle: folder?.label ?? "" };
  };
  const selectFolder = (folderId: string) => writeRoute({ view: route().view, folder: folderId || undefined });

  return (
    <div class={[styles.app, { [styles.usageLayout]: isUsage() }]}>
      <aside class={[styles.pane, styles.foldersPane]}>
        <header class={styles.sidebarHeader}>
          <nav class={styles.tabs} title={prettyPath(foldersReq().data?.root ?? "")}>
            <For each={VIEWS}>
              {(tab) => (
                <button
                  class={{ [styles.activeTab]: route().view === tab.view }}
                  aria-pressed={route().view === tab.view ? "true" : "false"}
                  onClick={() => switchView(tab.view)}
                >
                  {tab.label}
                </button>
              )}
            </For>
          </nav>
          <button class={styles.iconBtn} title="Refresh" onClick={() => setRefreshVersion((n) => n + 1)}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
        </header>
        <FolderList
          folders={folderList()}
          selected={isUsage() ? usageFolderId() : activeFolderId()}
          showAll={isUsage()}
          onSelect={selectFolder}
        />
      </aside>

      <Show when={isUsage()}>
        <main class={[styles.pane, styles.mainPane]}>
          <Dashboard
            records={usageReq().key === usageFolderId() ? (usageReq().data?.records ?? []) : []}
            modelAliases={usageReq().data?.modelAliases}
            title={usageScope().title}
            subtitle={usageScope().subtitle}
            loading={usageReq().loading}
            error={usageReq().error}
          />
        </main>
      </Show>

      <Show when={!isUsage()}>
        <section class={[styles.pane, styles.sessionsPane]}>
          <SessionList
            folder={activeFolder()}
            loadedFolder={loadedFolder()}
            sessions={folderSessions()}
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
      </Show>
    </div>
  );
}
