import { useCallback, useEffect, useState } from 'react';
import { useAuth } from './auth';
import { ApiError, errorText } from './api';

/** Fetch helper: tracks loading/error, reloads on deps change, and drops the session on 401. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const { onUnauthorized } = useAuth();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps);
  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await run());
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) onUnauthorized();
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [run, onUnauthorized]);
  useEffect(() => { void reload(); }, [reload]);
  return { data, error, loading, reload };
}
