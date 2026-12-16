import { useCallback, useEffect, useRef, useState } from 'react';
import { isAxiosError } from 'axios';

interface Resource<T> {
  key: string;
  data?: T;
  error?: unknown;
  pending: boolean;
  fetchedAt?: number;
}

// Keep a usable snapshot through a refresh, but never reuse data across vehicles,
// endpoints or filters. Unmounted and superseded requests cannot commit results.
export function useResource<T>(
  key: string | null,
  fetcher: (signal: AbortSignal) => Promise<T>,
  interval = 0,
  recover = false
) {
  const latest = useRef(fetcher);
  latest.current = fetcher;
  const [value, setValue] = useState<Resource<T>>();
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((n) => n + 1), []);

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: number | undefined;
    let inFlight = false;
    let attempts = 0;
    const request = async () => {
      if (inFlight || signal.aborted) return;
      inFlight = true;
      let delay = interval;
      setValue((old) => ({ ...(old?.key === key ? old : {}), key, pending: true }));
      try {
        const data = await latest.current(signal);
        attempts = 0;
        if (!signal.aborted) setValue({ key, data, pending: false, fetchedAt: Date.now() });
      } catch (error) {
        // A freshly reopened PWA may have no "online" event after a failed
        // request. Back off on transport errors, never retry rejected keys.
        if (recover && isAxiosError(error) && (!error.response || error.response.status >= 500)) {
          delay = Math.min(30000, 2000 * 2 ** Math.min(attempts++, 4));
        }
        if (!signal.aborted)
          setValue((old) => ({ ...(old?.key === key ? old : {}), key, pending: false, error }));
      } finally {
        inFlight = false;
        if (delay && !signal.aborted && !document.hidden) timer = window.setTimeout(request, delay);
      }
    };
    const visibility = () => {
      clearTimeout(timer);
      if (!document.hidden) void request();
    };
    if (interval || recover) document.addEventListener('visibilitychange', visibility);
    void request();
    return () => {
      clearTimeout(timer);
      controller.abort();
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [key, revision, interval, recover]);
  const active = value?.key === key ? value : undefined;
  return {
    data: active?.data,
    updatedAt: active?.fetchedAt,
    error: active?.error,
    pending: Boolean(key && (!active || active.pending)),
    refresh,
  };
}
