import { useEffect, useState } from 'react';
import { api } from '@/lib/mockApi';

interface AsyncState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
}

/**
 * Fetch once, then re-run whenever the live store emits (so tables/cards reflect
 * realtime mutations like acknowledged faults or drifting utilization).
 * `deps` lets callers force a refetch.
 */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []): AsyncState<T> & { refetch: () => void } {
  const [state, setState] = useState<AsyncState<T>>({ data: null, loading: true, error: null });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let alive = true;
    // don't flip to loading on background refetches — avoids UI flicker
    setState((s) => (s.data === null ? { ...s, loading: true } : s));
    fn()
      .then((d) => alive && setState({ data: d, loading: false, error: null }))
      .catch((e) => alive && setState((s) => ({ ...s, loading: false, error: e.message ?? 'Error' })));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nonce, ...deps]);

  // re-pull on live emits
  useEffect(() => api.subscribe(() => setNonce((n) => n + 1)), []);

  return { ...state, refetch: () => setNonce((n) => n + 1) };
}
