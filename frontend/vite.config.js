import { defineConfig, normalizePath } from 'vite';
import fs from 'node:fs';
import react from '@vitejs/plugin-react';
import path from 'path';
import { VitePWA } from 'vite-plugin-pwa';
// Keep the optional local collection out of ordinary production builds.
// Serve and package the same filenames so native URL handlers and the PWA
// can share the renderer. Each replacement carries its own content revision.
function localVehicles(preparing) {
    var _a;
    var root = path.resolve(__dirname, '.local-vehicles');
    var folder = path.join(root, 'vehicle');
    var read = function (file) { return JSON.parse(fs.readFileSync(file, 'utf8')); };
    if (!fs.existsSync(path.join(root, 'catalog.json')))
        throw new Error('Run npm run vehicles:personal -- <GLB folder> first');
    var cars = read(path.join(root, 'catalog.json'));
    var posters = read(path.join(root, 'posters.json'));
    var files = new Set(['CREDITS.txt']);
    var metadata = new Map();
    for (var _i = 0, _b = [
        ['catalog.json', cars],
        ['posters.json', posters],
    ]; _i < _b.length; _i++) {
        var _c = _b[_i], name_1 = _c[0], updates = _c[1];
        var id = normalizePath(path.resolve(__dirname, 'src/vehicle', name_1));
        var data = read(id);
        for (var _d = 0, _e = Object.keys(updates); _d < _e.length; _d++) {
            var key = _e[_d];
            if (!Object.prototype.hasOwnProperty.call(data, key))
                throw new Error('Unknown local vehicle: ' + key);
            data[key] = updates[key];
        }
        metadata.set(id, JSON.stringify(data));
    }
    for (var _f = 0, _g = Object.keys(cars); _f < _g.length; _f++) {
        var key = _g[_f];
        files.add("".concat(key, ".glb"));
        if (preparing)
            continue;
        if (!((_a = posters[key]) === null || _a === void 0 ? void 0 : _a.revision))
            throw new Error('Rebuild the missing local posters for ' + key);
        for (var i = 0; i < 4; i++)
            files.add("".concat(key, "-").concat(i, ".webp"));
    }
    files.forEach(function (file) {
        if (!fs.existsSync(path.join(folder, file)))
            throw new Error('Missing local vehicle asset: ' + file);
    });
    return {
        name: 'local-vehicles',
        enforce: 'pre',
        load: function (id) {
            return metadata.get(id);
        },
        configureServer: function (server) {
            server.middlewares.use('/vehicle', function (req, res, next) {
                var _a;
                var name = (_a = req.url) === null || _a === void 0 ? void 0 : _a.split('?')[0].slice(1);
                if (!name || !files.has(name))
                    return next();
                res.setHeader('Content-Type', name.endsWith('.glb')
                    ? 'model/gltf-binary'
                    : name.endsWith('.webp')
                        ? 'image/webp'
                        : 'text/plain; charset=utf-8');
                fs.createReadStream(path.join(folder, name)).on('error', next).pipe(res);
            });
        },
        writeBundle: function (_a) {
            var dir = _a.dir;
            if (!dir)
                throw new Error('Missing output directory');
            files.forEach(function (file) { return fs.copyFileSync(path.join(folder, file), path.join(dir, 'vehicle', file)); });
        },
    };
}
export default defineConfig(function (_a) {
    var mode = _a.mode;
    return ({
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
                                urlPattern: function (_a) {
                                    var sameOrigin = _a.sameOrigin, url = _a.url;
                                    return sameOrigin && /^\/assets\/(studio|echarts-vendor|VectorTiles)-[\w-]+\.(js|css)$/.test(url.pathname);
                                },
                                handler: 'CacheFirst',
                                options: {
                                    cacheName: 'cyberui-renderers-v1',
                                    expiration: { maxEntries: 12, maxAgeSeconds: 2592000 },
                                },
                            },
                            {
                                urlPattern: function (_a) {
                                    var sameOrigin = _a.sameOrigin, url = _a.url;
                                    return sameOrigin && /^\/vehicle\/[a-z0-9-]+\.(glb|webp)$/.test(url.pathname);
                                },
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
    });
});
