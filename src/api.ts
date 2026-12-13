import { createEffect, createSignal, type Accessor } from "solid-js";
import type { FolderInfo, SessionDetail, SessionSummary, UsageResponse } from "../shared/types.ts";

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(await response.text());
  return response.json() as Promise<T>;
}

export const api = {
  folders: () => fetchJson<{ root: string; folders: FolderInfo[] }>("/api/folders"),
  sessions: (folder: string) => fetchJson<SessionSummary[]>(`/api/sessions?folder=${encodeURIComponent(folder)}`),
  usage: (folder: string) => fetchJson<UsageResponse>(`/api/usage?folder=${encodeURIComponent(folder)}`),
  session: (file: string) => fetchJson<SessionDetail>(`/api/session?file=${encodeURIComponent(file)}`),
};

export interface Loadable<T> {
  data?: T;
  key?: string;
  error?: string;
  loading: boolean;
}

// An async memo would delay the selection update until the fetch resolves.
export function createFetch<T>(
  key: Accessor<string | undefined>,
  load: (key: string) => Promise<T>,
  version: Accessor<number>,
): Accessor<Loadable<T>> {
  const [state, setState] = createSignal<Loadable<T>>({ loading: false });
  createEffect(
    () => ({ key: key(), version: version() }),
    ({ key }) => {
      if (key === undefined) {
        setState({ loading: false });
        return;
      }
      let cancelled = false;
      setState((prev) => ({ ...prev, loading: true, error: undefined }));
      load(key).then(
        (data) => !cancelled && setState({ data, key, loading: false }),
        (err: unknown) => !cancelled && setState({ error: String(err), loading: false }),
      );
      return () => {
        cancelled = true;
      };
    },
  );
  return state;
}
