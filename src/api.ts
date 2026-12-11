import { createEffect, createSignal, type Accessor } from "solid-js";
import type { FolderInfo, SessionDetail, SessionSummary } from "../shared/types.ts";

async function get<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(await res.text());
  return res.json() as Promise<T>;
}

export const api = {
  folders: () => get<{ root: string; folders: FolderInfo[] }>("/api/folders"),
  sessions: (folder: string) => get<SessionSummary[]>(`/api/sessions?folder=${encodeURIComponent(folder)}`),
  session: (file: string) => get<SessionDetail>(`/api/session?file=${encodeURIComponent(file)}`),
};

export interface Loadable<T> {
  data?: T;
  error?: string;
  loading: boolean;
}

/**
 * Fetches whenever `key` or `version` changes and keeps showing the previous data while loading.
 * Deliberately not an async memo: async memos hold the whole UI frame until they resolve,
 * whereas we want the selection to move instantly and the old content to stay up with a spinner.
 */
export function createFetch<T>(
  key: Accessor<string | undefined>,
  load: (key: string) => Promise<T>,
  version: Accessor<number>,
): Accessor<Loadable<T>> {
  const [state, setState] = createSignal<Loadable<T>>({ loading: false });
  createEffect(
    () => ({ key: key(), version: version() }),
    ({ key }) => {
      if (!key) {
        setState({ loading: false });
        return;
      }
      let cancelled = false;
      setState((s) => ({ ...s, loading: true, error: undefined }));
      load(key).then(
        (data) => !cancelled && setState({ data, loading: false }),
        (err: unknown) => !cancelled && setState({ error: String(err), loading: false }),
      );
      return () => {
        cancelled = true;
      };
    },
  );
  return state;
}
