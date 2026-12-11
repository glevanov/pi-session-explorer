import { createMemo, createSignal, onSettled, Show } from "solid-js";
import { prettyPath } from "../shared/paths.ts";
import { api, createFetch } from "./api.ts";
import { Conversation } from "./Conversation.tsx";
import { FolderList } from "./FolderList.tsx";
import { SessionList } from "./SessionList.tsx";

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

  return (
    <div class="app">
      <aside class="pane folders-pane">
        <header class="brand">
          <span class="logo">π</span>
          <div>
            <div class="brand-title">Sessions</div>
            <div class="brand-sub" title={folders().data?.root}>
              {prettyPath(folders().data?.root ?? "…")}
            </div>
          </div>
          <button class="icon-btn" title="Refresh" onClick={() => setVersion((n) => n + 1)}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
        </header>
        <FolderList folders={folders().data?.folders ?? []} selected={folder()} onSelect={selectFolder} />
      </aside>

      <section class="pane sessions-pane">
        <SessionList
          folder={currentFolder()}
          sessions={sessions().data ?? []}
          loading={sessions().loading}
          selected={route().session}
          onSelect={selectSession}
        />
      </section>

      <main class="pane main-pane">
        <Show
          when={route().session}
          fallback={
            <div class="empty-state">
              <div class="empty-logo">π</div>
              <p>Select a session to read the conversation</p>
              <p class="hint">
                <kbd>↑</kbd> <kbd>↓</kbd> to move through sessions
              </p>
            </div>
          }
        >
          <Conversation
            detail={session().data}
            sessions={sessions().data ?? []}
            loading={session().loading}
            error={session().error}
            onOpen={selectSession}
          />
        </Show>
      </main>
    </div>
  );
}
