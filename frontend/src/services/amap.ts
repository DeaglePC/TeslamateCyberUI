// The JS API loader is a singleton. On failure allow a subsequent retry;
// when replacing a key reset the loader before it can reuse old credentials.
let key = '';
let pending: Promise<any> | undefined;
export function loadAMapSDK(candidate: string) {
  if (pending && key === candidate) return pending;
  const changed = key !== '';
  key = candidate;
  const attempt = (async () => {
    const module = await import('@amap/amap-jsapi-loader');
    const loader = module.default as typeof module.default & { reset: () => void };
    if (changed) loader.reset();
    const proxy = import.meta.env.VITE_AMAP_SERVICE_HOST?.trim();
    if (proxy) Object.assign(window, { _AMapSecurityConfig: { serviceHost: proxy } });
    return loader.load({
      key: candidate,
      version: '2.0',
      plugins: ['AMap.Polyline', 'AMap.Marker', 'AMap.CircleMarker', 'AMap.ToolBar'],
    });
  })();
  let timer: number;
  pending = Promise.race([
    attempt,
    new Promise<never>((_, reject) => {
      timer = window.setTimeout(() => reject(new Error('amap_timeout')), 12000);
    }),
  ])
    .catch((error: unknown) => {
      if (key === candidate) pending = undefined;
      throw error;
    })
    .finally(() => clearTimeout(timer));
  return pending;
}
