import { defineConfig, normalizePath, type Plugin } from 'vite';
import fs from 'node:fs';
import react from '@vitejs/plugin-react';
import path from 'path';
import { VitePWA } from 'vite-plugin-pwa';

// Keep the optional local collection out of ordinary production builds.
// Serve and package the same filenames so native URL handlers and the PWA
// can share the renderer. Each replacement carries its own content revision.
function localVehicles(preparing: boolean): Plugin {
  const root = path.resolve(__dirname, '.local-vehicles');
  const folder = path.join(root, 'vehicle');
  const read = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!fs.existsSync(path.join(root, 'catalog.json')))
    throw new Error('Run npm run vehicles:personal -- <GLB folder> first');
  const cars = read(path.join(root, 'catalog.json'));
  const posters = read(path.join(root, 'posters.json'));
  const files = new Set(['CREDITS.txt']);
  const metadata = new Map<string, string>();
  for (const [name, updates] of [
    ['catalog.json', cars],
    ['posters.json', posters],
  ] as const) {
    const id = normalizePath(path.resolve(__dirname, 'src/vehicle', name));
    const data = read(id);
    for (const key of Object.keys(updates)) {
      if (!Object.prototype.hasOwnProperty.call(data, key)) throw new Error('Unknown local vehicle: ' + key);
      data[key] = updates[key];
    }
    metadata.set(id, JSON.stringify(data));
  }
  for (const key of Object.keys(cars)) {
    files.add(`${key}.glb`);
    if (preparing) continue;
    if (!posters[key]?.revision) throw new Error('Rebuild the missing local posters for ' + key);
    for (let i = 0; i < 4; i++) files.add(`${key}-${i}.webp`);
  }
  files.forEach((file) => {
    if (!fs.existsSync(path.join(folder, file))) throw new Error('Missing local vehicle asset: ' + file);
  });
  return {
    name: 'local-vehicles',
    enforce: 'pre',
    load(id) {
      return metadata.get(id);
    },
    configureServer(server) {
      server.middlewares.use('/vehicle', (req, res, next) => {
        const name = req.url?.split('?')[0].slice(1);
        if (!name || !files.has(name)) return next();
        res.setHeader(
          'Content-Type',
          name.endsWith('.glb')
            ? 'model/gltf-binary'
            : name.endsWith('.webp')
              ? 'image/webp'
              : 'text/plain; charset=utf-8'
        );
        fs.createReadStream(path.join(folder, name)).on('error', next).pipe(res);
      });
    },
    writeBundle({ dir }) {
      if (!dir) throw new Error('Missing output directory');
      files.forEach((file) => fs.copyFileSync(path.join(folder, file), path.join(dir, 'vehicle', file)));
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    ['personal', 'native-personal', 'prepare-personal'].includes(mode) &&
      localVehicles(mode === 'prepare-personal'),
    !mode.startsWith('native') &&
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: 'script-defer',
        includeAssets: ['logo.png'],
        manifest: false,
        workbox: {
          // Explicit script-defer registration needs the auto-update flags here.
          skipWaiting: true,
          clientsClaim: true,
          importScripts: ['/vehicle-cache-upgrade.js'],
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}', 'vehicle/*.txt'],
          // Keep the interface available offline without downloading optional
          // renderers during setup. Cache their content-hashed files on use.
          globIgnores: ['assets/{studio,echarts-vendor,VectorTiles}-*.{js,css}'],
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [
            {
              urlPattern: ({ sameOrigin, url }) =>
                sameOrigin && /^\/assets\/(studio|echarts-vendor|VectorTiles)-[\w-]+\.(js|css)$/.test(url.pathname),
              handler: 'CacheFirst',
              options: {
                cacheName: 'cyberui-renderers-v1',
                expiration: { maxEntries: 12, maxAgeSeconds: 2592000 },
              },
            },
            {
              urlPattern: ({ sameOrigin, url }) =>
                sameOrigin && /^\/vehicle\/[a-z0-9-]+\.(glb|webp)$/.test(url.pathname),
              handler: 'CacheFirst',
              options: {
                cacheName: 'cyberui-vehicle-v2',
                expiration: { maxEntries: 16, maxAgeSeconds: 2592000 },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react-router-dom', 'zustand'],
          'echarts-vendor': ['echarts', 'echarts-for-react'],
          'map-vendor': ['leaflet', 'react-leaflet'],
          'amap-vendor': ['@amap/amap-jsapi-loader'],
        },
      },
    },
  },
}));
