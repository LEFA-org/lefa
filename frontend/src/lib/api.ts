import { createContext, createElement, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Me } from './types';

export type ApiResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; error: { code: string; message: string } };

/**
 * Backend read through the same-origin `/api` proxy (the session cookie is first-party).
 * Permission decisions stay in the API; pages render whatever it returns, errors included.
 */
export async function fetchApi<T>(path: string): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, { credentials: 'include', cache: 'no-store' });
  } catch {
    return { ok: false, status: 503, error: { code: 'unavailable', message: '서버에 연결할 수 없습니다.' } };
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, status: res.status, error: body.error ?? { code: 'error', message: '오류가 발생했습니다.' } };
  return { ok: true, status: res.status, data: body as T };
}

// ---------------------------------------------------------------- refresh
// `refresh()` re-runs every mounted useApi query (and the session) after a mutation, keeping the
// current data on screen until the new response arrives.
const RefreshContext = createContext<{ version: number; refresh: () => void }>({ version: 0, refresh: () => {} });

export const useRefresh = () => useContext(RefreshContext).refresh;

/** GET `path` (null = skip). Returns null until the first response for this path arrives. */
export function useApi<T>(path: string | null): ApiResult<T> | null {
  const { version } = useContext(RefreshContext);
  const [state, setState] = useState<{ path: string; result: ApiResult<T> } | null>(null);
  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    void fetchApi<T>(path).then((result) => { if (!cancelled) setState({ path, result }); });
    return () => { cancelled = true; };
  }, [path, version]);
  return path && state?.path === path ? state.result : null;
}

// ---------------------------------------------------------------- session
const SessionContext = createContext<{ me: Me | null; ready: boolean }>({ me: null, ready: false });

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  const [session, setSession] = useState<{ me: Me | null; ready: boolean }>({ me: null, ready: false });
  useEffect(() => {
    let cancelled = false;
    void fetchApi<Me>('/me').then((r) => { if (!cancelled) setSession({ me: r.ok ? r.data : null, ready: true }); });
    return () => { cancelled = true; };
  }, [version]);
  const value = useMemo(() => ({ version, refresh }), [version, refresh]);
  return createElement(RefreshContext.Provider, { value }, createElement(SessionContext.Provider, { value: session }, children));
}

/** Current viewer. `ready` is false until the first /me response. */
export const useSession = () => useContext(SessionContext);

// ---------------------------------------------------------------- document title
export function useTitle(title: string | null | undefined) {
  useEffect(() => {
    document.title = title ? `${title} · LEFA` : 'LEFA';
  }, [title]);
}
