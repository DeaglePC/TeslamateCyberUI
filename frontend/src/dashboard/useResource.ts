import { useCallback, useEffect, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import { useSettingsStore } from '@/store/settings';

interface Resource<T> {
  key: string;
  data?: T;
  error?: unknown;
  pending: boolean;
  fetchedAt?: number;
}

interface CacheEntry {
  data: unknown;
  fetchedAt: number;
}

const MAX_CACHE_ENTRIES = 250;
const FRESH_MS = 12000;
const resourceCache = new Map<string, CacheEntry>();

function scopedKey(baseUrl: string, apiKey: string, name: string) {
  return `${baseUrl}|${apiKey}|${name}`;
}

function readCache<T>(cacheKey: string): { data: T; fetchedAt: number } | undefined {
  const hit = resourceCache.get(cacheKey);
  if (!hit) return undefined;
  // Refresh LRU position
  resourceCache.delete(cacheKey);
  resourceCache.set(cacheKey, hit);
  return hit as { data: T; fetchedAt: number };
}

function writeCache(cacheKey: string, data: unknown, fetchedAt: number) {
  resourceCache.delete(cacheKey);
  resourceCache.set(cacheKey, { data, fetchedAt });
  if (resourceCache.size > MAX_CACHE_ENTRIES) {
    const oldest = resourceCache.keys().next().value;
    if (oldest !== undefined) resourceCache.delete(oldest);
  }
}

export function invalidateResourceCache(match?: string) {
  if (!match) {
    resourceCache.clear();
    return;
  }
  for (const k of resourceCache.keys()) {
    if (k.includes(match)) resourceCache.delete(k);
  }
}

// Keep a usable snapshot through a refresh, with scoped in-memory SWR caching
// so switching tabs or revisiting records paints instantly with zero skeleton flash.
// Unmounted and superseded requests cannot commit results.
export function useResource<T>(
  name: string | null,
  fetcher: (signal: AbortSignal, prime: (name: string, data: unknown) => void) => Promise<T>,
  interval = 0,
  recover = false,
  cacheable = true
) {
  const baseUrl = useSettingsStore((s) => s.baseUrl);
  const apiKey = useSettingsStore((s) => s.apiKey);
  const cacheKey = name && cacheable ? scopedKey(baseUrl, apiKey, name) : null;
  const key = cacheKey ?? name;
  const latest = useRef(fetcher);
  latest.current = fetcher;
  const [value, setValue] = useState<Resource<T> | undefined>(() => {
    if (!key || !cacheKey) return undefined;
    const hit = readCache<T>(cacheKey);
    return hit ? { key, data: hit.data, pending: false, fetchedAt: hit.fetchedAt } : undefined;
  });
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((n) => n + 1), []);

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: number | undefined;
    let inFlight = false;
    let attempts = 0;

    const cached = cacheKey ? readCache<T>(cacheKey) : undefined;
    const isFresh = Boolean(cached && revision === 0 && Date.now() - cached.fetchedAt < FRESH_MS);
    if (cached) {
      setValue((old) =>
        old?.key === key && old.fetchedAt === cached.fetchedAt
          ? old
          : { key, data: cached.data, pending: false, fetchedAt: cached.fetchedAt }
      );
    }

    const request = async () => {
      if (inFlight || signal.aborted) return;
      inFlight = true;
      let delay = interval;
      setValue((old) => {
        if (old?.key === key) return { ...old, pending: true };
        const hit = cacheKey ? readCache<T>(cacheKey) : undefined;
        return hit
          ? { key, data: hit.data, fetchedAt: hit.fetchedAt, pending: true }
          : { key, pending: true };
      });
      try {
        // A response may include another resource. Give it the same lifetime
        // and credential scope as a direct request, including cancellation.
        const data = await latest.current(signal, (name, data) => {
          if (!signal.aborted && cacheKey) writeCache(scopedKey(baseUrl, apiKey, name), data, Date.now());
        });
        if (signal.aborted) return;
        attempts = 0;
        const now = Date.now();
        if (cacheKey) writeCache(cacheKey, data, now);
        setValue({ key, data, pending: false, fetchedAt: now });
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

    if (isFresh) {
      if (interval && !document.hidden) {
        const remaining = Math.max(1000, interval - (Date.now() - cached!.fetchedAt));
        timer = window.setTimeout(request, remaining);
      }
    } else {
      void request();
    }

    return () => {
      clearTimeout(timer);
      controller.abort();
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [key, cacheKey, baseUrl, apiKey, revision, interval, recover]);

  const cachedSync = key && cacheKey ? readCache<T>(cacheKey) : undefined;
  const active =
    value?.key === key
      ? value
      : cachedSync
        ? { key: key!, data: cachedSync.data, fetchedAt: cachedSync.fetchedAt, pending: false, error: undefined }
        : undefined;
  return {
    data: active?.data,
    updatedAt: active?.fetchedAt,
    error: active?.error,
    pending: Boolean(
      key && (!active || (cacheable ? active.pending && active.data === undefined : active.pending))
    ),
    refresh,
  };
}
