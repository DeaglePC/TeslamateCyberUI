// Retire the old sedan and pickup, including posters used before the fleet
// catalog. Do not evict other vehicles or any settings on an app upgrade.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const legacy =
        /^\/vehicle\/(?:(?:highland|cybertruck)(?:\.glb|-\d+\.webp)|model-(?:red|graphite|white|silver)\.webp)$/;
      for (const name of await caches.keys()) {
        if (name !== 'cyberui-vehicle-v1' && name !== 'cyberui-vehicle-v2') continue;
        const cache = await caches.open(name);
        for (const request of await cache.keys()) {
          const url = new URL(request.url);
          if (
            url.origin === self.location.origin &&
            legacy.test(url.pathname) &&
            (!url.searchParams.has('v') ||
              (url.pathname.startsWith('/vehicle/highland') && url.searchParams.get('v') === 'studio1'))
          ) {
            await cache.delete(request);
          }
        }
      }
    })()
  );
});
