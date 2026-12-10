import { useEffect, useState } from "react";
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

/** Fetches whenever `key` changes; keeps showing previous data while loading. */
export function useLoad<T>(key: string | undefined, load: (key: string) => Promise<T>, refresh = 0): Loadable<T> {
  const [state, setState] = useState<Loadable<T>>({ loading: !!key });
  useEffect(() => {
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, refresh]);
  return state;
}
