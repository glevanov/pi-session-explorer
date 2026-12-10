import { useCallback, useEffect, useMemo, useState } from "react";
import { api, useLoad } from "./api.ts";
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

export function App() {
  const [route, setRoute] = useState(readRoute);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const onHash = () => setRoute(readRoute());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const folders = useLoad("all", api.folders, refresh);
  const folder = route.folder ?? folders.data?.folders[0]?.id;
  const sessions = useLoad(folder, api.sessions, refresh);
  const session = useLoad(route.session, api.session, refresh);

  const selectFolder = useCallback((id: string) => writeRoute({ folder: id }), []);
  const selectSession = useCallback((file: string) => writeRoute({ folder: file.split("/")[0], session: file }), []);

  const currentFolder = useMemo(() => folders.data?.folders.find((f) => f.id === folder), [folders.data, folder]);

  return (
    <div className="app">
      <aside className="pane folders-pane">
        <header className="brand">
          <span className="logo">π</span>
          <div>
            <div className="brand-title">Sessions</div>
            <div className="brand-sub" title={folders.data?.root}>
              {folders.data?.root.replace(/^\/(Users|home)\/[^/]+/, "~") ?? "…"}
            </div>
          </div>
          <button className="icon-btn" title="Refresh" onClick={() => setRefresh((n) => n + 1)}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </header>
        <FolderList folders={folders.data?.folders ?? []} selected={folder} onSelect={selectFolder} />
      </aside>

      <section className="pane sessions-pane">
        <SessionList
          key={folder}
          folder={currentFolder}
          sessions={sessions.data ?? []}
          loading={sessions.loading}
          selected={route.session}
          onSelect={selectSession}
        />
      </section>

      <main className="pane main-pane">
        {route.session ? (
          <Conversation detail={session.data} loading={session.loading} error={session.error} onOpen={selectSession} />
        ) : (
          <div className="empty-state">
            <div className="empty-logo">π</div>
            <p>Select a session to read the conversation</p>
            <p className="hint">
              <kbd>↑</kbd> <kbd>↓</kbd> to move through sessions
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
