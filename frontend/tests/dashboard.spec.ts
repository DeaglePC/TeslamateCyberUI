import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Car, ChargePricing, DriveDetail, PricingChange } from '../src/types';
import { vehicleAsset, type Body } from '../src/vehicle/model';
import { homeAngle } from '../src/vehicle/orbit';

const localPosters: Partial<Record<Body, { revision: string }>> =
  process.env.CYBERUI_TEST_PERSONAL === '1'
    ? JSON.parse(readFileSync('.local-vehicles/posters.json', 'utf8'))
    : {};
function posterUrl(body: Body, group: number) {
  const poster = localPosters[body];
  return poster ? `/vehicle/${body}-${group}.webp?v=${poster.revision}` : vehicleAsset(body, group);
}
const api = 'https://server.example';
const base = resolve(process.cwd(), '../backend/internal/middleware/mock_data');
const key = 'local-testing-only';
const errors = new WeakMap<Page, string[]>();

async function install(page: Page, webGL = false, fleet?: Partial<Car>[]) {
  // Force the static fallbacks for deterministic offline network tests. The
  // WebGL implementation is exercised separately with the installed browser.
  if (!webGL)
    await page.addInitScript(() =>
      Object.defineProperty(window, 'WebGL2RenderingContext', { value: undefined })
    );
  const jsErrors: string[] = [];
  errors.set(page, jsErrors);
  page.on('pageerror', (e) => jsErrors.push(e.message));
  const calls: { path: string; server: string; key: string }[] = [];
  const settings: Record<string, string> = { language: 'zh' };
  const state = {
    database: 200,
    disconnected: false,
    empty: false,
    recordLimit: undefined as number | undefined,
    driveDetail: undefined as Partial<DriveDetail> | undefined,
    wallpaper: { image: '', originalImage: '', hash: '' },
    wallpaperDeletes: 0,
    wallpaperUploads: 0,
    appearanceWrites: 0,
    chargingMinutes: undefined as number | undefined,
    chargeResponse: undefined as
      | ((path: string, change?: PricingChange) => { data: unknown; status?: number } | undefined)
      | undefined,
  };
  const time = Date.now();
  const stamp = (min: number) => new Date(time - min * 60000).toISOString();
  // Stub network services only. Render the real compiled SPA, SVG paths and mesh.
  await page.route('**/*', async (route) => {
    const request = route.request(),
      u = new URL(request.url());
    if (u.origin === 'http://127.0.0.1:5199') return route.continue();
    if (!u.pathname.startsWith('/api/v1/')) {
      if (u.hostname === 'tile.openstreetmap.org')
        return route.fulfill({
          contentType: 'image/png',
          body: Buffer.from(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAFAgH/YNfmzgAAAABJRU5ErkJggg==',
            'base64'
          ),
        });
      return route.abort();
    }
    const path = u.pathname.slice('/api/v1/'.length);
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'X-API-Key, Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const secret = request.headers()['x-api-key'] ?? '';
    calls.push({ path, server: u.origin, key: secret });
    const reply = (data: unknown, status = 200) =>
      route.fulfill({
        headers,
        status,
        json: { code: status === 200 ? 0 : status, message: status === 200 ? 'success' : 'test', data },
      });
    if (u.origin !== api || secret !== key) return reply(null, 401);
    if (state.disconnected) return reply(null, 503);
    if (state.chargeResponse && path.includes('charges/')) {
      const result = state.chargeResponse(
        path,
        request.method() === 'PUT' ? request.postDataJSON() : undefined
      );
      if (result) return reply(result.data, result.status);
    }
    if (path === 'auth/test') return route.fulfill({ headers, json: { status: 'ok' } });
    if (path === 'stats/database-size')
      return reply({ sizeBytes: 2480000000, measuredAt: stamp(1) }, state.database);
    if (path === 'settings') {
      if (request.method() === 'POST') {
        const { key, value } = request.postDataJSON();
        settings[key] = value;
      }
      if (request.method() === 'PUT') {
        state.appearanceWrites++;
        Object.assign(settings, request.postDataJSON());
      }
      return reply(settings);
    }
    if (path === 'background-image/hash') return reply({ hash: state.wallpaper.hash });
    if (path === 'background-image') {
      if (request.method() === 'POST') {
        state.wallpaper = { ...request.postDataJSON(), hash: 'upload-' + ++state.wallpaperUploads };
        return reply({ hash: state.wallpaper.hash });
      }
      if (request.method() === 'DELETE') {
        state.wallpaperDeletes++;
        state.wallpaper = { image: '', originalImage: '', hash: '' };
      }
      return reply(state.wallpaper);
    }
    if (path.endsWith('soc-history'))
      return reply(
        [81, 81, 53, null, 53, 65, 72, 72].map((soc, i) => ({
          date: stamp([1400, 1370, 1330, 900, 390, 300, 210, 10][i]),
          soc,
        }))
      );
    if (path.endsWith('states-timeline'))
      return reply(
        [0, 1, 0, 3, 5, 2, 0, 3, 5].map((state, i) => ({
          time: stamp([1500, 1370, 1330, 1300, 400, 390, 210, 200, 15][i]),
          state,
        }))
      );
    const file = 'api_v1_' + path.replace(/\/\d+/g, '/id').replaceAll('/', '_') + '.json';
    const data = JSON.parse(readFileSync(resolve(base, file), 'utf8')).data;
    if (state.driveDetail && /^drives\/\d+$/.test(path)) return reply({ ...data, ...state.driveDetail });
    if (state.recordLimit !== undefined && /\/(charges|drives)$/.test(path)) {
      data.items = data.items.slice(0, state.recordLimit);
      data.pagination.total = data.items.length;
    }
    if (path === 'cars')
      return reply(
        state.empty
          ? []
          : (fleet ?? [
              { ...data[0], name: 'Model 3', exteriorColor: 'RedMultiCoat' },
              { ...data[0], id: 2, name: 'Second' },
            ])
      );
    if (state.chargingMinutes !== undefined && /^charges\/\d+$/.test(path))
      return reply({ ...data, endDate: null });
    if (path.endsWith('/status'))
      return reply({
        ...data,
        carId: Number(path.split('/')[1]),
        batteryLevel: path.startsWith('cars/1/') ? 72 : 16,
        idealRange: 360,
        locked: true,
        state: 'online',
      });
    if (path.endsWith('stats/overview'))
      return reply({
        ...data,
        isCharging: path.startsWith('cars/1/'),
        chargingPower: 7,
        chargeEnergyAdded: 14.4,
        chargeDurationMin: state.chargingMinutes ?? 120,
      });
    if (path.endsWith('drives/stats_summary'))
      return reply({
        ...data,
        dailyStats: [{ date: '2026-02-15', count: 3, distance: 54, duration: 82, efficiency: 144 }],
      });
    if (path.endsWith('charges/stats_summary')) data.dailyStats.forEach((s: any) => (s.pricedCount = 0));
    return reply(data);
  });
  return { state, calls, settings };
}
async function open(page: Page) {
  const fixtures = await install(page);
  await page.goto('/?backend=' + encodeURIComponent(api) + '&apikey=' + key, {
    waitUntil: 'domcontentloaded',
  });
  await expect(page.locator('.soc')).toHaveText('72%');
  expect(page.url()).not.toContain(key);
  return fixtures;
}
const nav = (page: Page, item: string) =>
  page.locator('nav .nav-item').filter({ hasText: item }).first().tap();
test.afterEach(async ({ page }) => {
  expect(errors.get(page) || []).toEqual([]);
});

test('the app name stays Watt a Drive while the install metadata follows the language', async ({ page }) => {
  await install(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  const checkName = async (lang: string) => {
    const name = 'Watt a Drive';
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    await expect(page.locator('.welcome-brand .brand')).toHaveText(name);
    await expect(page).toHaveTitle(name);
    await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute('content', name);
    const href = await page.locator('link[rel="manifest"]').getAttribute('href');
    const manifest = await page.request.get(href!);
    expect(await manifest.json()).toMatchObject({ name, short_name: name, lang, start_url: '/' });
  };
  await checkName('zh-CN');
  await page.getByRole('button', { name: 'EN', exact: true }).tap();
  await checkName('en');
  await page.reload();
  await checkName('en');
  await page.getByRole('button', { name: '中文' }).tap();
  await checkName('zh-CN');
});

test('onboarding, authentication, editing and removing connections', async ({ page }) => {
  const { calls } = await install(page);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('nav')).toHaveCount(0);
  await expect(page.locator('.welcome-vehicle .car')).toHaveAttribute('data-paint', 'silver');
  await page.locator('.cfg-form .primary').tap();
  await expect(page.getByRole('alert')).toContainText('地址');
  await page.locator('#serverURL').fill('https://name:secret@host/');
  await page.locator('.cfg-form .primary').tap();
  await expect(page.getByRole('alert')).toContainText('HTTPS');
  expect(calls).toHaveLength(0);
  await page.locator('#serverURL').fill(api + '/api/v1/');
  await page.locator('#serverKey').fill('wrong');
  await page.locator('.cfg-form .primary').tap();
  await expect(page.getByRole('alert')).toContainText('API Key');
  expect(calls.map((c) => c.path)).toEqual(['auth/test']);
  await page.locator('#serverKey').fill(key);
  await page.locator('#serverKey').press('Enter');
  await expect(page.locator('.soc')).toHaveText('72%');
  await nav(page, '设置');
  await page.getByText('服务器地址', { exact: true }).tap();
  await page.locator('#serverURL').fill('https://other.example/');
  await expect(page.locator('#serverKey')).toHaveValue('');
  await page.locator('.cfg-form .primary').tap();
  await expect(page.getByRole('alert')).toContainText('API Key');
  expect(calls.filter((c) => c.server !== api)).toEqual([
    { server: 'https://other.example', path: 'auth/test', key: '' },
  ]);
  await page.keyboard.press('Escape');
  await expect(page.locator('.prefs')).toContainText(api);
  await page.getByText('服务器地址', { exact: true }).tap();
  await page.getByRole('button', { name: '移除服务器' }).tap();
  await page.getByRole('button', { name: '确认移除' }).tap();
  await expect(page.locator('#serverURL')).toHaveValue('');
  await expect(page).toHaveTitle('Watt a Drive');
  await page.reload();
  await expect(page.locator('.onboarding')).toBeVisible();
});

test('battery history bridges offline gaps while keeping the activity strip and real samples', async ({ page }) => {
  await open(page);
  const chart = page.locator('.history-chart');
  async function expectContinuousHistory() {
    await expect(chart.locator('.activity-strip rect[fill="var(--offline)"]')).toHaveCount(2);
    await expect(chart.locator('.chart-line')).toHaveCount(1);
    await expect(chart.locator('.chart-area')).toHaveCount(1);
    await expect(chart.locator('.charge-trace')).toHaveCount(1);
    await expect(chart).toHaveAttribute('aria-valuemax', '6');
  }
  await expectContinuousHistory();
  await chart.focus();
  await page.keyboard.press('Home');
  for (const soc of [81, 53, 53, 65, 72, 72]) {
    await page.keyboard.press('ArrowRight');
    await expect(chart.locator('.chart-tip b')).toHaveText(soc + ' %');
  }
  await page.keyboard.press('Escape');

  await page.getByText('24 小时', { exact: true }).tap();
  await expectContinuousHistory();
  // The middle of this long offline gap must snap to an actual reading.
  const width = await chart.evaluate((node) => node.clientWidth);
  await chart.tap({ position: { x: Math.round(width * 0.55), y: 40 } });
  await expect(chart).toHaveAttribute('aria-valuenow', '3');
  await expect(chart.locator('.chart-tip b')).toHaveText('53 %');
});

test('live data, state overlay, unit conversion, low battery and retry', async ({ page }) => {
  const { state } = await open(page);
  await expect(page.locator('.range')).toHaveText('360km');
  await expect(page.locator('.facts')).toContainText('14.4');
  await expect(page.locator('.history-chart .charge-trace')).toHaveCount(1);
  await page.getByRole('button', { name: '活动时间线' }).tap();
  await expect(page.locator('dialog .timeline-rows')).toContainText('充电');
  await page.keyboard.press('Escape');
  await expect(page.locator('.chart-line')).toHaveAttribute('d', /Q/);
  await page.getByText('24 小时', { exact: true }).tap();
  await page.locator('.history-chart').focus();
  await page.keyboard.press('End');
  await expect(page.locator('.chart-tip')).toContainText('72 %');
  await page.keyboard.press('Home');
  await expect(page.locator('.chart-tip')).toContainText('81 %');
  await page.keyboard.press('Escape');
  state.disconnected = true;
  await page.getByRole('button', { name: '刷新车况' }).tap();
  await expect(page.getByText(/显示上次车况/)).toBeVisible();
  await expect(page.locator('.soc')).toHaveText('72%');
  state.disconnected = false;
  await page.getByText('重试').first().tap();
  await expect(page.getByText(/显示上次车况/)).toHaveCount(0);
  await page.getByRole('button', { name: '车辆详情', exact: true }).tap();
  await page.locator('.vehicle-sheet select').selectOption('2');
  await page.getByLabel('关闭', { exact: true }).tap();
  await expect(page.locator('.soc')).toHaveText('16%');
  await expect(page.locator('.hero .status')).toContainText('电量偏低');
  await nav(page, '设置');
  await page.getByRole('button', { name: '英里', exact: true }).tap();
  await page.getByRole('button', { name: '浅色', exact: true }).tap();
  await nav(page, '车况');
  await expect(page.locator('.range')).toHaveText('224mi');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.locator('.soc')).toHaveText('16%');
});

test('database size is server data, permission and missing responses never display zero', async ({
  page,
}) => {
  const { state, calls } = await open(page);
  expect(calls.some((item) => item.path === 'stats/database-size')).toBe(false);
  await nav(page, '设置');
  await expect(page.locator('.storage-size')).toHaveText('2.48 GB');
  await page.locator('.storage-size').tap();
  await expect(page.locator('.db-reading')).toContainText('2,480,000,000');
  for (const [code, text] of [
    [403, '无查看权限'],
    [404, '服务器未提供'],
    [504, '读取超时'],
    [503, '读取失败'],
  ] as const) {
    state.database = code;
    await page.locator('dialog .primary').tap();
    await expect(page.locator('.db-reading')).toContainText(text);
    await expect(page.locator('.db-reading .num')).toHaveText('—');
  }
  state.database = 200;
  await page.locator('dialog .primary').tap();
  await expect(page.locator('.db-reading .num')).toHaveText('2.48GB');
});

test('AMap checks a draft before saving and falls back on removal', async ({ page }) => {
  const { settings } = await open(page);
  // Stand in for the provider, not the app's validation or settings client.
  await page.route('https://webapi.amap.com/maps**', (r) => {
    const ok = new URL(r.request().url()).searchParams.get('key') === 'map-test-valid';
    return r.fulfill({
      contentType: 'application/javascript',
      body: ok
        ? 'window.AMap={Map:function(){}};window.___onAPILoaded()'
        : 'window.___onAPILoaded("INVALID_USER_KEY")',
    });
  });
  await nav(page, '设置');
  const row = page.getByRole('button', { name: /高德地图 API Key/ }).first();
  await row.tap();
  const secret = page.locator('#amapKey');
  await expect(secret).toHaveAttribute('type', 'password');
  await page.locator('dialog .primary').tap();
  await expect(page.getByRole('alert')).toBeVisible();
  await secret.fill('map-test-invalid');
  await page.locator('dialog .primary').tap();
  await expect(page.getByRole('alert')).toContainText('地图加载失败');
  expect(settings.amapKey).toBeUndefined();
  await secret.fill('map-test-valid');
  await page.locator('dialog .primary').tap();
  await expect(page.locator('dialog')).toHaveCount(0);
  expect(settings.amapKey).toBe('map-test-valid');
  expect(settings.mapType).toBe('amap');
  await row.tap();
  await expect(page.locator('dialog')).not.toContainText('map-test-valid');
  await page.getByRole('button', { name: '移除高德密钥' }).tap();
  await page.getByRole('button', { name: '确认移除' }).tap();
  await expect(page.locator('dialog')).toHaveCount(0);
  expect(settings.amapKey).toBe('');
  expect(settings.mapType).toBe('openstreet');
  await expect(page.locator('.prefs')).toContainText('OpenStreetMap');
});

async function mockWallpaper(page: Page) {
  return page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 400;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#a05242';
    context.fillRect(0, 0, 640, 400);
    context.fillStyle = '#43374f';
    context.fillRect(0, 300, 640, 100);
    return canvas.toDataURL('image/png');
  });
}
const showAppearance = async (page: Page) => {
  await page
    .locator('.pref-row')
    .filter({ hasText: /主题与背景|Themes and wallpaper/ })
    .tap();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('.theme-preset')).toHaveCount(6);
  return dialog;
};

test('wallpaper upload, crop and deletion stay in the same dialog and preserve the original', async ({
  page,
}) => {
  const { state, settings } = await open(page);
  await nav(page, '设置');
  const dialog = await showAppearance(page);
  await expect(dialog.locator('.add-wallpaper')).toBeVisible();
  await expect(dialog.getByRole('slider')).toHaveCount(0);
  const input = dialog.locator('input[type="file"]');
  const original = await mockWallpaper(page);
  const file = {
    name: 'sky.png',
    mimeType: 'image/png',
    buffer: Buffer.from(original.split(',')[1], 'base64'),
  };
  await input.setInputFiles({ ...file, buffer: Buffer.from('broken photo') });
  await expect(dialog.getByRole('alert')).toContainText('无法读取');
  await input.setInputFiles(file);
  await expect(dialog).toHaveAccessibleName('裁剪背景');
  await expect(dialog.locator('.crop-caption')).toContainText('640 × 400');
  await dialog.getByText('适配屏幕').tap();
  const selection = dialog.locator('.crop-move');
  const box = (await selection.boundingBox())!;
  expect(box.width).toBeLessThan(box.height);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 34, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  expect((await selection.boundingBox())!.x).toBeGreaterThan(box.x + 24);
  // Some Android WebViews deliver the release before the last move frame.
  await page.mouse.down();
  await selection.evaluate((el) => {
    el.addEventListener('pointermove', (event) => event.stopPropagation(), { capture: true, once: true });
  });
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.up();
  expect(Math.abs((await selection.boundingBox())!.x - box.x)).toBeLessThan(2);
  await dialog.locator('.crop-e').press('Shift+ArrowLeft');
  expect((await selection.boundingBox())!.width).toBeLessThan(box.width - 5);
  await page.keyboard.press('Escape');
  await expect(dialog.locator('.add-wallpaper')).toBeVisible();
  expect(state.wallpaperUploads).toBe(0);
  await input.setInputFiles(file);
  await dialog.getByText('适配屏幕').tap();
  await dialog.getByText('应用背景').tap();
  await expect(page.locator('.custom-backdrop')).toHaveCount(1);
  await expect(dialog.locator('.wallpaper-photo')).toBeVisible();
  expect(state.wallpaper.originalImage).toBe(original);
  expect(state.wallpaper.image.startsWith('data:image/jpeg')).toBeTruthy();
  await dialog.getByText('裁剪', { exact: true }).tap();
  await expect(dialog.locator('.crop-caption')).toContainText('640 × 400');
  await dialog.getByText('完整原图').tap();
  state.disconnected = true;
  await dialog.getByText('应用背景').tap();
  await expect(dialog.getByRole('alert')).toContainText('上传失败');
  expect(state.wallpaperUploads).toBe(1);
  state.disconnected = false;
  await dialog.getByText('应用背景').tap();
  await expect(dialog.locator('.wallpaper-photo')).toBeVisible();
  expect(state.wallpaperUploads).toBe(2);
  await dialog.getByText('浅色', { exact: true }).tap();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await dialog.getByRole('switch').tap();
  await expect(dialog.locator('.sampled-color')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  expect(settings.theme).toBe('auto');
  await page.reload();
  const reloaded = await showAppearance(page);
  await expect(reloaded.locator('.sampled-color')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await reloaded.locator('.remove-wallpaper').tap();
  await expect(reloaded.getByText(/原图将从服务器删除/)).toBeVisible();
  await reloaded.getByText('取消').tap();
  expect(state.wallpaperDeletes).toBe(0);
  await reloaded.locator('.remove-wallpaper').tap();
  state.disconnected = true;
  await reloaded.getByText('确认删除').tap();
  await expect(reloaded.getByRole('alert')).toContainText('删除失败');
  await expect(page.locator('.background-set')).toHaveCount(1);
  state.disconnected = false;
  await reloaded.getByText('确认删除').tap();
  await expect(reloaded.locator('.add-wallpaper')).toBeVisible();
  expect(state.wallpaperDeletes).toBe(1);
  expect(settings.theme).toBe('light');
  expect(settings.autoThemeFromBg).toBe('false');
  await expect(page.locator('.custom-backdrop')).toHaveCount(0);
  await page.reload();
  await expect((await showAppearance(page)).locator('.add-wallpaper')).toBeVisible();
});

test('appearance presets, adaptive colors and card sliders preview before a single server write', async ({
  page,
}) => {
  const { state, settings, calls } = await install(page);
  const image = await mockWallpaper(page);
  state.wallpaper = { image, originalImage: image, hash: 'legacy' };
  Object.assign(settings, { theme: 'auto', autoThemeFromBg: 'true', cardOpacity: '70', cardBlur: '16' });
  await page.goto('/?backend=' + encodeURIComponent(api) + '&apikey=' + key);
  await nav(page, '设置');
  const dialog = await showAppearance(page);
  await expect(dialog.getByRole('switch')).toBeChecked();
  await expect(dialog.locator('.sampled-color')).toBeVisible();
  await dialog.locator('summary').tap();
  await expect(dialog.locator('.appearance-palette i')).toHaveCount(6);
  await dialog.getByRole('switch').tap();
  await expect(dialog.getByRole('switch')).not.toBeChecked();
  const token = async (name: string) =>
    page.locator('html').evaluate((el, n) => getComputedStyle(el).getPropertyValue(n).trim(), name);
  const accents = new Set();
  const charge = await token('--charge');
  for (const button of await dialog.locator('.theme-preset').all()) {
    await button.tap();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    accents.add(await token('--accent'));
    if (settings.theme !== 'light') expect(await token('--charge')).toBe(charge);
  }
  expect(accents.size).toBe(6);
  const writes = state.appearanceWrites;
  const opacity = dialog.getByRole('slider', { name: '不透明度' });
  const rect = (await opacity.boundingBox())!;
  await page.mouse.move(rect.x + rect.width * 0.69, rect.y + rect.height / 2);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width * 0.4, rect.y + rect.height / 2, { steps: 8 });
  const preview = await opacity.inputValue();
  expect(Number(preview)).toBeLessThan(50);
  await expect(dialog.locator('.wallpaper-preview')).toHaveCSS('--card-opacity', preview + '%');
  expect(state.appearanceWrites).toBe(writes);
  await page.mouse.up();
  await expect.poll(() => settings.cardOpacity).toBe(preview);
  expect(state.appearanceWrites).toBe(writes + 1);
  await expect(page.locator('html')).toHaveCSS('--card-opacity', preview + '%');
  const blur = dialog.getByRole('slider', { name: '背景模糊' });
  await blur.press('ArrowRight');
  await expect.poll(() => settings.cardBlur).toBe('17');
  await expect(dialog.locator('.wallpaper-card')).toHaveCSS('backdrop-filter', 'blur(17px)');
  state.disconnected = true;
  await dialog.getByText('重置').tap();
  await expect(dialog.getByRole('alert')).toContainText('保存失败');
  await expect(blur).toHaveValue('17');
  state.disconnected = false;
  await dialog.getByText('重置').tap();
  await expect(blur).toHaveValue('16');
  await expect(opacity).toHaveValue('70');
  await dialog.getByLabel('关闭').tap();
  await nav(page, '车况');
  await expect(page.locator('.hero')).toHaveCSS('backdrop-filter', 'blur(16px)');
  await expect(page.locator('.page-scroll')).toHaveCSS('mask-image', 'none');
  expect(await page.locator('.hero').evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(
    'rgba(0, 0, 0, 0)'
  );
  const reads = () => calls.filter((x) => x.path === 'background-image').length;
  expect(reads()).toBe(1);
  await page.reload();
  await expect(page.locator('.background-set')).toHaveCount(1);
  // Let the restored dashboard finish its requests before the next reload cancels them in WebKit.
  await expect(page.locator('.history-chart .chart-line').first()).toBeVisible();
  expect(reads()).toBe(1);
  state.wallpaper = { image: '', originalImage: '', hash: '' };
  await page.reload();
  await nav(page, '设置');
  await expect((await showAppearance(page)).locator('.add-wallpaper')).toBeVisible();
  await expect(page.locator('.custom-backdrop')).toHaveCount(0);
});

test('wallpaper settings fit compact English screens, landscape and desktop widths', async ({ page }) => {
  const { state, settings } = await install(page);
  const image = await mockWallpaper(page);
  state.wallpaper = { image, originalImage: '', hash: 'classic' };
  settings.language = 'en';
  settings.theme = 'light';
  await page.goto('/?backend=' + encodeURIComponent(api) + '&apikey=' + key);
  await nav(page, 'Settings');
  await page.getByRole('button', { name: 'Large', exact: true }).tap();
  const dialog = await showAppearance(page);
  await expect(dialog.locator('.remove-wallpaper')).toBeVisible();
  for (const [width, height] of [
    [320, 568],
    [850, 390],
    [820, 1180],
    [1300, 850],
  ]) {
    await page.setViewportSize({ width, height });
    const check = async () => {
      const tooWide = await dialog
        .locator('.sheet-body, .action, .theme-preset, .appearance-slider, .crop-stage, .crop-caption')
        .evaluateAll((nodes) =>
          nodes.filter((n) => n.clientWidth > 0 && n.scrollWidth - n.clientWidth > 2).map((n) => n.className)
        );
      expect(tooWide, 'width ' + width).toEqual([]);
    };
    await check();
    await dialog.getByText('Crop', { exact: true }).tap();
    await expect(dialog.locator('.crop-move')).toBeVisible();
    await check();
    await dialog.getByText('Cancel', { exact: true }).tap();
    await dialog.locator('.remove-wallpaper').tap();
    await check();
    await dialog.getByText('Cancel', { exact: true }).tap();
  }
});

test('a long running charge keeps the full time inside its own column', async ({ page }) => {
  const { state } = await install(page);
  state.chargingMinutes = 17 * 60 + 31;
  await page.goto('/charges/9?backend=' + encodeURIComponent(api) + '&apikey=' + key);
  const facts = page.locator('.detail-content.charge .facts');
  const duration = facts.locator('time');
  await expect(duration).toHaveAttribute('aria-label', '17小时 31分钟');
  await expect(duration).toHaveAttribute('datetime', 'PT1051M');
  await expect(facts).toContainText('当前功率');
  for (const width of [320, 375, 390, 430, 820, 1360]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(duration).toBeVisible();
    const metrics = await facts.evaluate((row) =>
      Array.from(row.children, (cell) => {
        const parts = cell.querySelectorAll('time > span');
        return {
          overflow: cell.scrollWidth - cell.clientWidth,
          wrapped:
            parts.length === 2 &&
            Math.abs(parts[0].getBoundingClientRect().top - parts[1].getBoundingClientRect().top) > 1,
        };
      })
    );
    for (const cell of metrics) {
      expect(cell.overflow, String(width)).toBeLessThanOrEqual(1);
      expect(cell.wrapped, String(width)).toBe(false);
    }
  }
});

test('the speed and power chart follows its card width and uses one label per series', async ({ page }) => {
  const { settings } = await install(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/drives/211?backend=' + encodeURIComponent(api) + '&apikey=' + key);
  const toggle = page.locator('.detail-content .disclosure');
  await toggle.tap();
  const plot = page.locator('.speed-power-card .viz-box');
  const labels = plot.locator('svg text');
  await expect(labels.filter({ hasText: '速度 km/h' })).toHaveCount(1);
  await expect(labels.filter({ hasText: '功率 kW' })).toHaveCount(1);
  const size = async () => plot.evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  const phone = await size();
  expect(phone.width / phone.height).toBeGreaterThan(1.1);
  await page.setViewportSize({ width: 390, height: 680 });
  expect((await size()).height).toBe(phone.height);
  await page.setViewportSize({ width: 320, height: 568 });
  const small = await size();
  expect(small.height).toBeLessThanOrEqual(phone.height);
  expect(small.width / small.height).toBeGreaterThan(1.0);
  await expect.poll(() => plot.locator('svg').evaluate((svg) => svg.clientHeight)).toBe(small.height);
  settings.unit = 'imperial';
  settings.language = 'en';
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.reload();
  await toggle.tap();
  await expect(labels.filter({ hasText: 'Speed mph' })).toHaveCount(1);
  await expect(labels.filter({ hasText: 'Power kW' })).toHaveCount(1);
  const desktop = await size();
  expect(desktop.height).toBeGreaterThanOrEqual(phone.height);
  expect(desktop.height).toBeLessThanOrEqual(320);
});

test('short record lists fit their contents and long lists scroll beside the detail', async ({ page }) => {
  const { state } = await open(page);
  const panel = page.locator('.entries');
  const rows = panel.locator('.activity-row');
  const checkCompact = async () => {
    await expect(rows).toHaveCount(1);
    const row = rows.first();
    const gap = await row.evaluate((el) => {
      const card = el.closest('.entries')!;
      return card.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom;
    });
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThanOrEqual(16);
    await expect(row).toHaveCSS('border-bottom-width', '0px');
  };
  state.recordLimit = 1;
  await nav(page, '充电');
  await checkCompact();
  await page.setViewportSize({ width: 1024, height: 740 });
  await expect(page.locator('.has-selection .record-detail')).toBeVisible();
  await checkCompact();
  await nav(page, '驾驶');
  await expect(panel.locator('.act-icon.drive')).toBeVisible();
  await checkCompact();

  state.recordLimit = undefined;
  await page.setViewportSize({ width: 1024, height: 580 });
  await page.reload();
  await expect(rows).toHaveCount(6);
  await expect(rows.first()).toHaveCSS('border-bottom-width', '1px');
  await expect(rows.last()).toHaveCSS('border-bottom-width', '0px');
  expect(await panel.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  await rows.last().tap();
  await expect(rows.last()).toHaveAttribute('aria-current', 'true');
});

test('drive stops follow the detail width, expand independently and preserve overnight times', async ({ page }) => {
  const { state } = await open(page);
  state.driveDetail = {
    startLocation: '星河中心地下停车场, 12, 晨光路, 科技园街道, 南山区, 深圳市, 广东省, 518000, 中国',
    endLocation: '云海图书馆，云海路 26 号，星湖社区，滨海街道，南山区，深圳市，广东省，518055，中国',
    startDate: '2026-12-14T15:46:00Z',
    endDate: '2026-12-14T16:09:00Z',
  };
  await page.setViewportSize({ width: 320, height: 700 });
  await nav(page, '驾驶');
  await page.locator('.entries .activity-row').first().tap();
  const stops = page.locator('.stops');
  const start = stops.locator('.drive-stop').first();
  const end = stops.locator('.drive-stop').last();
  const stacked = () =>
    stops.evaluate((el) => {
      const [a, b] = Array.from(el.querySelectorAll('.drive-stop'), (n) => n.getBoundingClientRect());
      return b.top > a.bottom && a.left === b.left && el.scrollWidth <= el.clientWidth + 1;
    });
  await expect(start.locator('strong')).toHaveText('星河中心地下停车场');
  await expect(end.locator('strong')).toHaveText('云海图书馆');
  await expect(stops.locator('time')).toHaveText(['23:46', '12/15 00:09']);
  await expect(stops.locator(':scope > svg')).toBeHidden();
  expect(await stacked()).toBe(true);
  const toggle = start.getByRole('button', { name: '起点完整地址' });
  await toggle.tap();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(end.getByRole('button')).toHaveAttribute('aria-expanded', 'false');
  expect(await start.locator('.stop-address').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  expect(await stacked()).toBe(true);
  await toggle.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');

  await page.setViewportSize({ width: 820, height: 980 });
  await expect(page.locator('.has-selection .stops')).toBeVisible();
  await expect.poll(stacked).toBe(true);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(stops.locator(':scope > svg')).toBeVisible();
  await expect(stops.getByRole('button')).toHaveCount(0);
  expect((await end.boundingBox())!.x).toBeGreaterThan((await start.boundingBox())!.x);
});

test('narrow drill-down, shared range, split view, chart and advanced details', async ({ page }) => {
  await open(page);
  await nav(page, '驾驶');
  await page.locator('.entries .activity-row').first().tap();
  await expect(page.locator('.tabs')).toHaveCount(0);
  await expect(page.locator('.detail-chart .chart-line')).toHaveAttribute('d', /C/);
  await page.locator('.detail-chart .graph').focus();
  await page.keyboard.press('Home');
  await expect(page.locator('.chart-tip')).toContainText('km/h');
  await page.getByRole('button', { name: '电量', exact: true }).tap();
  await expect(page.locator('.detail-chart h3')).toContainText('%');
  await page.locator('.disclosure').tap();
  await expect(page.locator('.extra-analysis')).toBeVisible();
  await page.locator('.back').tap();
  await page.locator('.appbar .pill').tap();
  await page.getByRole('button', { name: '近 30 天' }).tap();
  await expect(page).toHaveURL(/preset=month/);
  await page.getByRole('button', { name: '统计' }).tap();
  await expect(page.locator('.metric-tabs')).toBeVisible();
  await page.getByText('平均能耗', { exact: true }).tap();
  await expect(page.locator('.daily h2')).toHaveText('平均能耗');
  await nav(page, '充电');
  await expect(page).toHaveURL(/charges.*preset=month.*view=stats/);
  await expect(page.locator('.metric-tabs .stat').last()).toContainText('—');
  await page.getByRole('button', { name: '记录', exact: true }).tap();
  await page.setViewportSize({ width: 1312, height: 860 });
  await expect(page.locator('.has-selection .record-detail')).toBeVisible();
  await page.getByRole('button', { name: '功率', exact: true }).tap();
  await expect(page.locator('.detail-chart h3')).toContainText('kW');
  await page.getByRole('button', { name: '功率/SoC', exact: true }).tap();
  await expect(page.locator('.detail-chart h3')).toContainText('功率 / 电量');
  await page.locator('.detail-content .disclosure').tap();
  await expect(page.locator('.extra-details .charge-electrical-card')).toBeVisible();
});

test('new v3 telemetry charts render across home, drive stats, charge stats, and details without overflow', async ({
  page,
}) => {
  await install(page);
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.goto('/?backend=' + encodeURIComponent(api) + '&apikey=' + key);

  // Home insights: Battery Health + Sleep Health Tracker
  await expect(page.locator('.battery-health-card')).toBeVisible();
  await expect(page.locator('.battery-health-card')).toContainText('94.7');
  await expect(page.locator('.battery-health-card .viz-box svg circle')).toHaveCount(10);
  await expect(page.locator('.sleep-health-card')).toBeVisible();
  await expect(page.locator('.sleep-health-card .tracker-cell')).toHaveCount(30);

  // Drive stats: Temp Efficiency + 7x24 Habits
  await page.goto('/drives?preset=month&view=stats');
  await expect(page.locator('.temp-eff-card')).toBeVisible();
  await expect(page.locator('.temp-eff-card .viz-box svg circle')).toHaveCount(9);
  await expect(page.locator('.habit-heatmap-card')).toBeVisible();
  await expect(page.locator('.habit-heatmap-card .habit-cell')).toHaveCount(168);

  // Charge stats: AC/DC Mix + DC Charging Envelope
  await page.goto('/charges?preset=month&view=stats');
  await expect(page.locator('.charging-mix-card')).toBeVisible();
  await expect(page.locator('.charging-mix-card')).toContainText('93.6%');
  await expect(page.locator('.dc-envelope-card')).toBeVisible();
  await expect(page.locator('.dc-envelope-card .viz-box svg path').first()).toBeVisible();

  // Mobile narrow viewport: verify zero horizontal overflow on Home insights & stats
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('.battery-health-card')).toBeVisible();
  const overflow = await page.evaluate(() => {
    const scroll = document.querySelector('.page-scroll');
    return scroll ? scroll.scrollWidth - scroll.clientWidth : 0;
  });
  expect(overflow).toBeLessThanOrEqual(2);
});

test('native tabs and watch payloads use the same selected car without secrets', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as any;
    w.cyberNative = 'ios';
    w.snapshots = [];
    w.tabs = [];
    w.webkit = {
      messageHandlers: {
        cyberTabs: { postMessage: (data: any) => w.tabs.push(data) },
        vehicleSnapshot: { postMessage: (data: any) => w.snapshots.push(data) },
      },
    };
  });
  const { state: fixture } = await open(page);
  const { respond, writes } = pricingFixture();
  fixture.chargeResponse = respond;
  await expect(page.locator('nav.tabs')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (window as any).tabs.at(-1).show)).toBe(true);
  await expect.poll(() => page.evaluate(() => (window as any).snapshots.at(-1)?.battery)).toBe(72);
  await page.evaluate(() => (window as any).cyberNavigate('settings'));
  await page.locator('.storage-size').tap();
  await expect.poll(() => page.evaluate(() => (window as any).tabs.at(-1).show)).toBe(false);
  expect(await page.evaluate(() => (window as any).cyberOpenChargePricing(9))).toBe(false);
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => (window as any).tabs.at(-1).show)).toBe(true);
  const state = await page.evaluate(() => (window as any).snapshots);
  expect(JSON.stringify(state)).not.toMatch(/MOCKVIN|server\.example|local-testing-only|apiKey|amapKey/);
  expect(state.some((x: any) => x.databaseBytes === 2480000000)).toBeTruthy();
  expect(state.some((x: any) => x.charge?.id === 9 && x.charge?.end)).toBeTruthy();
  expect(await page.evaluate(() => (window as any).cyberOpenChargePricing(8))).toBe(false);
  expect(await page.evaluate(() => (window as any).cyberOpenChargePricing(9))).toBe(true);
  await expect(page.locator('.pricing-form')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.pricing-form')).toHaveCount(0);
  expect(writes).toHaveLength(0);
});

test('Apple launch preview only keeps display data and clears across cars and connections', async ({ page }) => {
  await checkLaunchPreview(page, false);
});

test('Android launch preview handles a late message port and clears across cars and connections', async ({ page }) => {
  await checkLaunchPreview(page, true);
});

test('Windows uses bundled routes, one early fleet read and a display-only preview', async ({ page }) => {
  const { calls } = await install(page);
  await savedConnection(page, 1);
  await page.addInitScript(() => {
    const w = window as any;
    w.cyberNative = 'windows';
    w.previews = [];
    w.cyberPreview = { postMessage: (value: unknown) => w.previews.push(value) };
  });
  await page.setViewportSize({ width: 1250, height: 820 });
  await page.goto('/');
  await expect(page.locator('.hero .soc')).toHaveText('72%');
  const previews = () => page.evaluate(() => (window as any).previews);
  await expect.poll(async () => (await previews()).at(-1)).toMatchObject({ action: 'save', battery: 72 });
  expect(calls.filter(c => c.path === 'cars')).toHaveLength(1);
  expect(calls.filter(c => c.path.endsWith('/status'))).toHaveLength(1);
  await expect(page.locator('nav.rail-tabs')).toBeVisible();
  await page.setViewportSize({ width: 850, height: 650 });
  await expect(page.locator('nav.top-tabs')).toBeVisible();
  await page.evaluate(() => (window as any).cyberNavigate('settings'));
  await expect(page).toHaveURL(/#\/settings$/);
  await page.getByText('服务器地址', { exact: true }).tap();
  await expect(page.getByText('使用当前站点')).toHaveCount(0);
  await page.getByRole('button', { name: '移除服务器' }).tap();
  await page.getByRole('button', { name: '确认移除' }).tap();
  await expect.poll(async () => (await previews()).at(-1)).toEqual({ action: 'clear' });
  expect(JSON.stringify(await previews())).not.toMatch(/MOCKVIN|server\.example|local-testing-only|apiKey|amapKey/);
});

test('a disabled graphics context falls back to raster tiles and can leave the dashboard', async ({ page }) => {
  await install(page, true);
  await savedConnection(page, 1);
  await page.addInitScript(() => {
    // WebView2 may expose WebGL2 even if the driver blocks context creation.
    HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, {
      apply(target, canvas, args) {
        return args[0] === 'webgl2' || args[0] === 'webgl' ? null : Reflect.apply(target, canvas, args);
      },
    });
  });
  await page.goto('/');
  await expect(page.locator('.osm-raster .leaflet-tile-loaded').first()).toBeAttached();
  await expect(page.locator('.leaflet-gl-layer')).toHaveCount(0);
  await nav(page, '设置');
  await expect(page.locator('.storage-size')).toContainText('2.48');
});

async function checkLaunchPreview(page: Page, android: boolean) {
  await page.addInitScript((android) => {
    const w = window as any;
    w.previews = [];
    if (android) {
      w.cyberNative = 'android';
      return;
    }
    w.webkit = {
      messageHandlers: {
        dashboardPreview: { postMessage: (payload: unknown) => w.previews.push(payload) },
      },
    };
  }, android);
  const events = () => page.evaluate(() => (window as any).previews);
  const last = async () => (await events()).at(-1);
  const { state } = await open(page);
  if (android) {
    await page.evaluate(() => {
      const channel = new MessageChannel();
      channel.port1.onmessage = (event) => (window as any).previews.push(JSON.parse(event.data));
      window.dispatchEvent(new MessageEvent('message', {
        data: 'dashboardPreview', ports: [channel.port2],
      }));
    });
  }
  await expect.poll(last).toMatchObject({
    action: 'save', battery: 72, range: '360', metric: true, name: 'Model 3',
  });
  const first = await last();
  expect(first.at).toBeGreaterThan(0);
  expect(Object.keys(first).sort()).toEqual([
    'action', 'at', 'battery', 'body', 'cabin', 'count', 'english', 'group', 'light',
    'metric', 'name', 'odometer', 'outside', 'range', 'row',
  ]);

  await page.getByRole('button', { name: '车辆详情', exact: true }).tap();
  const before = (await events()).length;
  await page.locator('.vehicle-sheet select').selectOption('2');
  await page.getByLabel('关闭', { exact: true }).tap();
  await expect.poll(last).toMatchObject({ action: 'save', battery: 16, name: 'Second' });
  const changed = (await events()).slice(before);
  expect(changed[0]).toEqual({ action: 'clear' });
  expect(changed.some((x: any) => x.battery === 72)).toBe(false);

  state.disconnected = true;
  await page.getByRole('button', { name: '刷新车况' }).tap();
  await expect.poll(last).toEqual({ action: 'unavailable' });
  state.disconnected = false;
  await page.getByText('重试').first().tap();
  await expect.poll(last).toMatchObject({ action: 'save', battery: 16 });
  await nav(page, '设置');
  await page.getByText('服务器地址', { exact: true }).tap();
  await page.getByRole('button', { name: '移除服务器' }).tap();
  await page.getByRole('button', { name: '确认移除' }).tap();
  await expect.poll(last).toEqual({ action: 'clear' });
  expect(JSON.stringify(await events())).not.toMatch(/MOCKVIN|server\.example|local-testing-only|apiKey|amapKey/);
}

test('iPhone sends a bounded crop to the Watch only by opt-in and clears it on removal', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as any;
    w.cyberNative = 'ios';
    w.snapshots = [];
    w.tabs = [];
    w.webkit = {
      messageHandlers: {
        cyberTabs: { postMessage: (data: unknown) => w.tabs.push(data) },
        vehicleSnapshot: { postMessage: (data: unknown) => w.snapshots.push(data) },
      },
    };
  });
  const { state, settings } = await install(page);
  const original = await mockWallpaper(page);
  state.wallpaper = { image: original, originalImage: original, hash: 'manual' };
  await page.goto('/?backend=' + encodeURIComponent(api) + '&apikey=' + key);
  await expect(page.locator('.hero .soc')).toHaveText('72%');
  await page.evaluate(() => (window as any).cyberNavigate('settings'));
  const dialog = await showAppearance(page);
  await dialog.getByText('极光', { exact: true }).tap();
  const tab = () => page.evaluate(() => (window as any).tabs.at(-1));
  const glance = () => page.evaluate(() => (window as any).snapshots.filter((s: any) => s.connected).at(-1));
  const toggle = dialog.getByRole('switch', { name: /Apple Watch/ });
  await expect(toggle).not.toBeChecked();
  await expect.poll(async () => (await tab()).accentHex).toBe('#e2a4f1');
  await expect.poll(async () => (await glance()).themeAccent).toBe('#e2a4f1');
  expect((await glance()).wallpaper).toBeUndefined();
  await toggle.tap();
  await expect.poll(async () => !!(await glance()).wallpaper).toBe(true);
  const data = (await glance()).wallpaper;
  const preview = Buffer.from(data, 'base64');
  expect(preview.length).toBeLessThanOrEqual(12 * 1024);
  expect(preview.subarray(0, 3)).toEqual(Buffer.from([255, 216, 255]));
  expect(JSON.stringify(await page.evaluate(() => (window as any).snapshots))).not.toContain(
    original.split(',')[1]
  );
  expect(settings.watchWallpaper).toBeUndefined();
  await toggle.tap();
  await expect.poll(async () => (await glance()).wallpaper).toBeUndefined();
  await toggle.tap();
  await expect.poll(async () => (await glance()).wallpaper).toBe(data);
  await dialog.locator('.remove-wallpaper').tap();
  await dialog.getByText('确认删除').tap();
  await expect(dialog.locator('.add-wallpaper')).toBeVisible();
  await expect.poll(async () => (await glance()).wallpaper).toBeUndefined();
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('cyberui-settings')!).state.watchWallpaper)
  ).toBe(false);
});

test('touch navigation, large type, dark and light layouts, and compact widths', async ({ page }) => {
  await open(page);
  const check = async (where: string) => {
    const overflow = await page.evaluate(() => {
      const selectors = [
        '.page-scroll',
        '.appbar',
        '.hero',
        '.facts',
        '.facts > div',
        '.activity-row',
        '.timeline',
        '.recent',
        '.pref-group',
        '.pref-row',
        '.cfg-form',
        '.seg',
        '.entry',
        '.entries',
        '.record-detail',
        '.detail-content',
        '.stat',
        '.sheet-body',
        '.sidebar',
        '.top-tabs',
      ];
      return Array.from(document.querySelectorAll(selectors.join(',')))
        .filter((node) => node.clientWidth > 0 && node.scrollWidth - node.clientWidth > 2)
        .map((n) => [n.className, n.scrollWidth - n.clientWidth]);
    });
    expect(overflow, where).toEqual([]);
  };
  for (const [width, height] of [
    [320, 568],
    [360, 740],
    [412, 892],
    [750, 710],
    [820, 1180],
    [1024, 768],
    [1440, 900],
    [1980, 1100],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('nav.tabs')).toHaveCount(width < 750 ? 1 : 0);
    await check('home ' + width);
  }
  await expect(page.locator('.sidebar .brand')).toHaveText('Watt a Drive');
  await expect(page).toHaveTitle('车辆概览 · Watt a Drive');
  await nav(page, '设置');
  await page.getByText('较大', { exact: true }).tap();
  await page.locator('.pref-row').filter({ hasText: '语言' }).tap();
  await page.locator('dialog .locale-option').filter({ hasText: 'English' }).tap();
  await expect(page.getByText('Database size', { exact: true })).toBeVisible();
  await expect(page.locator('.sidebar .brand')).toHaveText('Watt a Drive');
  await expect(page).toHaveTitle('Settings · Watt a Drive');
  for (const [width, height] of [
    [1300, 800],
    [820, 1180],
    [402, 874],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('nav.tabs')).toHaveCount(width < 750 ? 1 : 0);
    await check('settings, English, enlarged ' + width);
  }
  await page.getByRole('button', { name: 'Solid', exact: true }).tap();
  await expect(page.locator('html')).toHaveAttribute('data-material', 'solid');
  await nav(page, 'Status');
  await check('320, English, enlarged, home');
  await nav(page, 'Drives');
  await page.locator('.entries .activity-row').first().tap();
  await expect(page.locator('.detail-content')).toBeVisible();
  await check('320, English, enlarged, details');
});

async function savedConnection(page: Page, selectedCarId: number) {
  await page.addInitScript(([baseUrl, apiKey, selectedCarId]) => {
    localStorage.setItem('cyberui-settings', JSON.stringify({
      state: { baseUrl, apiKey, selectedCarId, language: 'zh' }, version: 0,
    }));
  }, [api, key, selectedCarId]);
}

test('a verified connection can supply the first reading without another vehicle request', async ({ page }) => {
  const { calls } = await install(page);
  const car = JSON.parse(readFileSync(resolve(base, 'api_v1_cars.json'), 'utf8')).data[0];
  const status = JSON.parse(readFileSync(resolve(base, 'api_v1_cars_id_status.json'), 'utf8')).data;
  await page.route('**/api/v1/auth/test?includeStatus=first', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fallback();
    expect(route.request().headers()['x-api-key']).toBe(key);
    return route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: { status: 'ok', cars: [{ ...car, initialStatus: { ...status, batteryLevel: 47 } }] },
    });
  });
  await page.goto('/?backend=' + encodeURIComponent(api) + '&apikey=' + key);
  await expect(page.locator('.hero .soc')).toHaveText('47%');
  expect(calls.filter((c) => c.path === 'cars' || c.path.endsWith('/status'))).toEqual([]);
  await page.getByRole('button', { name: '刷新车况' }).tap();
  await expect(page.locator('.hero .soc')).toHaveText('72%');
});

for (const platform of ['android', 'ios', 'ipad', 'mac']) {
  test(platform + ' consumes a matching native launch once, then refreshes normally', async ({ page }) => {
    const { calls } = await install(page);
    await savedConnection(page, 1);
    const cars = JSON.parse(readFileSync(resolve(base, 'api_v1_cars.json'), 'utf8')).data;
    const status = JSON.parse(readFileSync(resolve(base, 'api_v1_cars_id_status.json'), 'utf8')).data;
    await page.addInitScript(({ platform, cars, status }) => {
      const w = window as any;
      w.cyberNative = platform;
      w.launchActions = [];
      const handle = (request: any) => {
        w.launchActions.push(request.action);
        if (request.action === 'take' && request.selectedCarId === 1)
          return { cars, status: { ...status, batteryLevel: 67 } };
        return null;
      };
      if (platform === 'android') {
        w.cyberLaunch = true;
        addEventListener('load', () => setTimeout(() => {
          const pipe = new MessageChannel();
          pipe.port1.onmessage = ({ data }) => {
            const result = handle(JSON.parse(data));
            if (result) pipe.port1.postMessage(JSON.stringify(result));
          };
          window.dispatchEvent(new MessageEvent('message', { data: 'dashboardPreview', ports: [pipe.port2] }));
        }, 50));
      } else {
        w.webkit = { messageHandlers: {
          launchFleet: { postMessage: async (request: unknown) => handle(request) },
          dashboardPreview: { postMessage: handle },
        } };
      }
    }, { platform, cars, status });
    await page.goto('/');
    await expect(page.locator('.hero .soc')).toHaveText('67%');
    await expect.poll(() => page.evaluate(() => (window as any).launchActions)).toContain('remember');
    expect(calls.filter((c) => c.path === 'cars' || c.path.endsWith('/status'))).toEqual([]);
    await page.getByRole('button', { name: '刷新车况' }).tap();
    await expect(page.locator('.hero .soc')).toHaveText('72%');
    expect(calls.filter((c) => c.path.endsWith('/status'))).toHaveLength(1);
  });
}

test('a mismatched native vehicle is discarded with its fleet', async ({ page }) => {
  const { calls } = await install(page);
  await savedConnection(page, 1);
  await page.addInitScript(() => {
    const w = window as any;
    w.cyberNative = 'ios';
    w.webkit = { messageHandlers: {
      launchFleet: { postMessage: async () => ({
        cars: [{ id: 2, name: 'Wrong fleet' }],
        status: { carId: 1, batteryLevel: 67 },
      }) },
    } };
  });
  await page.goto('/');
  await expect(page.locator('.hero .soc')).toHaveText('72%');
  expect(calls.filter((c) => c.path === 'cars')).toHaveLength(1);
  expect(calls.filter((c) => c.path.endsWith('/status')).map((c) => c.path)).toEqual(['cars/1/status']);
});

test('a missing Android port falls back to the standard API', async ({ page }) => {
  const { calls } = await install(page);
  await savedConnection(page, 1);
  await page.addInitScript(() => {
    const w = window as any;
    w.cyberNative = 'android';
    w.cyberLaunch = true;
  });
  await page.goto('/');
  await expect(page.locator('.hero .soc')).toHaveText('72%');
  expect(calls.filter((c) => c.path === 'cars' || c.path.endsWith('/status'))).toHaveLength(2);
});

test('browser starts reading before the application module and consumes each request once', async ({ page }) => {
  const { calls } = await install(page);
  await savedConnection(page, 1);
  let finish!: () => void;
  const held = new Promise<void>((resolve) => { finish = resolve; });
  await page.route('**/assets/index-*.js', async (route) => {
    await held;
    await route.fallback();
  });
  try {
    await page.goto('/', { waitUntil: 'commit' });
    await expect.poll(() => calls.filter((c) => c.path === 'cars' || c.path.endsWith('/status')).length).toBe(2);
    expect(await page.locator('.hero').count()).toBe(0);
  } finally { finish(); }
  await expect(page.locator('.hero .soc')).toHaveText('72%');
  expect(calls.filter((c) => c.path === 'cars' || c.path.endsWith('/status'))).toHaveLength(2);
});

for (const selected of [2, 99]) {
  test(`cold launch starts status in parallel and validates saved car ${selected}`, async ({ page }) => {
    const { calls } = await install(page);
    await savedConnection(page, selected);
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route('**/api/v1/cars', async (route) => {
      await held;
      await route.fallback();
    });
    const path = `cars/${selected}/status`;
    const early = page.waitForResponse(api + '/api/v1/' + path, { timeout: 5000 });
    try {
      await page.goto('/');
      await early;
      await expect(page.locator('.home-grid.loading')).toBeVisible();
      await expect(page.locator('.hero')).toHaveCount(0);
    } finally {
      release();
    }
    await expect(page.locator('.hero .soc')).toHaveText(selected === 2 ? '16%' : '72%');
    expect(calls.filter((c) => c.path.endsWith('/status')).map((c) => c.path)).toEqual(
      selected === 2 ? [path] : [path, 'cars/1/status']
    );
  });
}

test('the first vehicle can include status once and still refresh normally', async ({ page }) => {
  const first = JSON.parse(readFileSync(resolve(base, 'api_v1_cars.json'), 'utf8')).data[0];
  const status = JSON.parse(readFileSync(resolve(base, 'api_v1_cars_id_status.json'), 'utf8')).data;
  const fleet = [{ ...first, initialStatus: { ...status, batteryLevel: 61 } }];
  const { calls } = await install(page, false, fleet);
  const list = page.waitForRequest(api + '/api/v1/cars?includeStatus=first');
  await page.goto('/?backend=' + encodeURIComponent(api) + '&apikey=' + key);
  await list;
  await expect(page.locator('.hero .soc')).toHaveText('61%');
  expect(calls.some((c) => c.path.endsWith('/status'))).toBe(false);
  await page.getByRole('button', { name: '刷新车况' }).tap();
  await expect(page.locator('.hero .soc')).toHaveText('72%');
  expect(calls.filter((c) => c.path.endsWith('/status'))).toHaveLength(1);
});

test('missing vehicles stay distinct from an unconfigured or unreachable server', async ({ page }) => {
  const { state } = await install(page);
  state.empty = true;
  await page.goto('/?backend=' + encodeURIComponent(api) + '&apikey=' + key);
  await expect(page.getByText(/暂无车辆数据/)).toBeVisible();
  await expect(page.locator('.onboarding,.hero')).toHaveCount(0);
  await nav(page, '设置');
  await expect(page.locator('.storage-size')).toHaveText('2.48 GB');
});

test('the welcome car and the built-in demo share the Quicksilver finish', async ({ page }) => {
  const demo = JSON.parse(readFileSync(resolve(base, 'api_v1_cars.json'), 'utf8')).data;
  await install(page, true, demo);
  const requests: string[] = [];
  page.on('request', (req) => {
    if (/\/studio-|\.glb/.test(req.url())) requests.push(req.url());
  });
  await page.goto('/', { waitUntil: 'networkidle' });
  const welcome = page.locator('.welcome-vehicle');
  await expect(welcome.locator('.car')).toHaveAttribute('data-paint', 'silver');
  expect(requests).toEqual([]);
  await welcome.tap();
  await expect(welcome.locator('canvas')).toHaveAttribute('data-paint', 'silver', { timeout: 18000 });
  await page.locator('#serverURL').fill(api);
  await page.locator('#serverKey').fill(key);
  await page.locator('#serverKey').press('Enter');
  const home = page.locator('.vehicle-home');
  await expect(home.locator('.car')).toHaveAttribute('data-paint', 'silver');
  await expect(home.locator('canvas')).toHaveAttribute('data-paint', 'silver');
});

test('3D car, alternate paint, slider, and persisted solid navigation', async ({ page, browserName }) => {
  await install(page, true);
  await page.goto('/?backend=' + encodeURIComponent(api) + '&apikey=' + key);
  const art = page.locator('.vehicle-home');
  const canvas = art.locator('canvas');
  await expect(canvas).toBeVisible({ timeout: 18000 });
  const start = await canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL().length);
  expect(start).toBeGreaterThan(2000);
  await art.focus();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL().length)).not.toBe(start);
  await art.tap();
  const selected = page.locator('.vehicle-inspector canvas');
  await expect(selected).toHaveAttribute('data-paint', 'classicRed');
  await page.getByRole('button', { name: '快银' }).tap();
  await expect(selected).toHaveAttribute('data-paint', 'silver');
  await page.getByRole('button', { name: '恢复原车颜色' }).tap();
  await expect(selected).toHaveAttribute('data-paint', 'classicRed');
  await page.getByRole('button', { name: '快银' }).tap();
  await page.keyboard.press('Escape');
  await expect(art.locator('.car')).toHaveAttribute('data-paint', 'classicRed');
  await expect(canvas).toHaveAttribute('data-paint', 'classicRed');
  await expect(canvas).toBeVisible();
  const box = (await page.locator('.tabs').boundingBox())!;
  const x = box.x + box.width / 8,
    y = box.y + box.height / 2;
  if (browserName === 'chromium') {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + box.width * 0.75, y, { steps: 8 });
    await page.mouse.up();
  } else await page.touchscreen.tap(x + box.width * 0.75, y);
  await expect(page.locator('.prefs')).toBeVisible();
  await page.getByRole('button', { name: '不透明' }).tap();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-material', 'solid');
});

test('offline startup recovers even without an online event', async ({ page }) => {
  const { state } = await open(page);
  await expect(page.locator('.leaflet-container')).toBeVisible();
  state.disconnected = true;
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByText('无法读取车辆状态')).toBeVisible();
  state.disconnected = false;
  await expect(page.locator('.soc')).toHaveText('72%');
});

test('custom date range and a direct trip URL survive navigation and reload', async ({ page }) => {
  const { calls } = await open(page);
  await nav(page, '驾驶');
  await page.locator('.appbar .pill').tap();
  await page.getByRole('button', { name: '自定义', exact: true }).tap();
  const fields = page.locator('.date-form input');
  await fields.first().fill('2025-05-07');
  await fields.last().fill('2025-06-04');
  await page.getByRole('button', { name: '应用', exact: true }).tap();
  await expect(page).toHaveURL(/start=2025-05-07.*end=2025-06-04/);
  await page.locator('.entries .activity-row').first().tap();
  await expect(page).toHaveURL(/drives\/211/);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('section.detail-chart .chart-line')).toBeVisible();
  await page.locator('.back').tap();
  await expect(page).toHaveURL(/start=2025-05-07.*end=2025-06-04/);
  expect(calls.some((c) => c.path === 'drives/211/positions')).toBeTruthy();
});

// Standard TeslaMate model codes, regional refreshes and explicit model labels
// from compatible servers. All identifiers, VINs and car data below are synthetic.
const bodies = [
  ['Y', 'DeepBlue', 'modely', 'blue'],
  ['X', 'PearlWhiteMultiCoat', 'modelx', 'white'],
  ['S', 'LunarSilver', 'models', 'lunar'],
  ['Cybertruck', '', 'cybertruck', 'steel'],
  ['3', 'MidnightSilver', 'model3', 'midnight'],
  ['Model 3 Highland', 'PR01', 'highland', 'red'],
  ['Model Y', 'PB01', 'juniper', 'glacier'],
  ['Y', 'PN03', 'modelyl', 'cosmic'],
  ['Tesla Semi', 'SolidBlack', 'semi', 'black'],
  ['Roadster', 'MidnightCherryRed', 'roadster', 'cherry'],
] as const;
const variants = () =>
  bodies.map(([model, exteriorColor], i) => ({
    id: i + 1,
    name: 'Fleet ' + (i + 1),
    model,
    exteriorColor,
    vin: i === 4 ? '5YJ3E1EA0M0000000' : undefined,
  }));
const connectedUrl = '/?backend=' + encodeURIComponent(api) + '&apikey=' + key;

test('dragging right turns the car toward the front, dragging left reveals its side at fixed scale', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 752 });
  await install(page, true, [
    { id: 1, model: 'Model 3 Highland', name: 'Model 3', exteriorColor: 'RedMultiCoat' },
  ]);
  await page.goto(connectedUrl);
  const car = page.locator('.vehicle-home.live');
  await expect(car).toBeVisible({ timeout: 18000 });
  const box = (await car.boundingBox())!;
  for (const selector of ['.hero-heading .status', '.hero .capacity']) {
    const control = (await page.locator(selector).boundingBox())!;
    expect(control.x + control.width).toBeLessThanOrEqual(box.x + 0.5);
  }
  // Measure opaque pixels only. The floor shadow extends beyond the body.
  const silhouette = () =>
    car.locator('canvas').evaluate(async (source: HTMLCanvasElement) => {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const copy = document.createElement('canvas');
      copy.width = source.width;
      copy.height = source.height;
      const ctx = copy.getContext('2d')!;
      ctx.drawImage(source, 0, 0);
      const pixels = ctx.getImageData(0, 0, copy.width, copy.height).data;
      let left = copy.width,
        right = 0,
        top = copy.height,
        bottom = 0;
      for (let i = 3; i < pixels.length; i += 4) {
        if (pixels[i] < 210) continue;
        const x = (i >> 2) % copy.width,
          y = Math.floor((i >> 2) / copy.width);
        left = Math.min(x, left);
        right = Math.max(x, right);
        top = Math.min(y, top);
        bottom = Math.max(y, bottom);
      }
      return { buffer: [copy.width, copy.height], width: right - left, height: bottom - top };
    });
  const initial = await silhouette();
  expect(initial.width).toBeGreaterThan(initial.buffer[0] * 0.65);
  const x = box.x + box.width * 0.5,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + (box.width * (90 - homeAngle)) / 235, y, { steps: 5 });
  const front = await silhouette();
  expect(front.buffer).toEqual(initial.buffer);
  expect(front.width / initial.width).toBeLessThan(0.65);
  expect(front.height / initial.height).toBeGreaterThan(0.9);
  expect(front.height / initial.height).toBeLessThan(1.15);
  await page.mouse.up();
  await expect(page.locator('.vehicle-sheet')).toHaveCount(0);
  expect(await silhouette()).toEqual(front);
  const frame = () => car.locator('canvas').evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const frontPixels = await frame();
  await car.press('Home');
  expect(await silhouette()).toEqual(initial);
  const initialPixels = await frame();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - (box.width * homeAngle) / 235, y, { steps: 5 });
  await page.mouse.up();
  const side = await silhouette();
  expect(side.buffer).toEqual(initial.buffer);
  expect(side.width).toBeGreaterThan(initial.width);
  await car.press('Home');
  await car.press('ArrowRight');
  expect((await silhouette()).width).toBeLessThan(initial.width);
  await car.press('ArrowLeft');
  expect(await silhouette()).toEqual(initial);
  // Only the horizontal component should drive the turntable, even on a diagonal drag.
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + box.height * 0.35, { steps: 3 });
  expect(await silhouette()).toEqual(initial);
  expect((await frame()) === initialPixels).toBe(true);
  await page.mouse.move(x + (box.width * (90 - homeAngle)) / 235, y + box.height * 0.35, { steps: 5 });
  await page.mouse.up();
  expect(await silhouette()).toEqual(front);
  expect((await frame()) === frontPixels).toBe(true);
  await page.waitForTimeout(3000);
  await car.press('ArrowLeft');
  const nudged = await silhouette();
  await page.waitForTimeout(3000);
  expect(await silhouette()).toEqual(nudged);
  await expect.poll(silhouette, { timeout: 4300 }).toEqual(initial);
  expect((await frame()) === initialPixels).toBe(true);
});

for (const [body, model] of [
  ['highland', 'Model 3 Highland'],
  ['juniper', 'Model Y Juniper'],
]) {
  test(`${body} keeps a highlight on dark paint and the poster matches the parked view`, async ({ page }) => {
    await install(page, true, [{ id: 1, model, exteriorColor: 'StealthGrey' }]);
    await page.goto(connectedUrl);
    const home = page.locator('.vehicle-home.live');
    await expect(home).toBeVisible({ timeout: 18000 });
    await expect(home.locator('canvas')).toHaveAttribute('data-body', body);
    await expect(home.locator('canvas')).toHaveAttribute('data-paint', 'graphite');
    const result = await home.evaluate(async (host) => {
      const source = host.querySelector('canvas')!;
      const row = host.querySelector('image')!;
      const poster = new Image();
      poster.src = row.href.baseVal;
      await poster.decode();
      const canvas = document.createElement('canvas');
      const w = (canvas.width = row.width.baseVal.value);
      const h = (canvas.height = row.ownerSVGElement!.height.baseVal.value);
      const context = canvas.getContext('2d', { willReadFrequently: true })!;
      context.drawImage(poster, 0, row.y.baseVal.value);
      const fallback = context.getImageData(0, 0, w, h).data;
      context.clearRect(0, 0, w, h);
      context.drawImage(source, 0, 0, w, h);
      const live = context.getImageData(0, 0, w, h).data;

      // Compare premultiplied pixels so transparent pixels and WebP rounding
      // have little influence. A missing reflection, different zoom or stale
      // color sheet should be visible even on GPUs with different antialiasing.
      let difference = 0;
      const door: number[] = [];
      for (let i = 0; i < live.length; i += 4) {
        const a = live[i + 3],
          b = fallback[i + 3];
        difference += Math.abs(a - b);
        for (let channel = i; channel < i + 3; channel++)
          difference += Math.abs(live[channel] * a - fallback[channel] * b) / 255;
        const x = ((i / 4) % w) / w,
          y = Math.floor(i / 4 / w) / h;
        if (x > 0.48 && x < 0.7 && y > 0.36 && y < 0.62 && a > 240)
          door.push((live[i] + 2 * live[i + 1] + live[i + 2]) / 4);
      }
      door.sort((a, b) => a - b);
      return {
        difference: difference / live.length,
        aspect: source.width / source.height,
        posterAspect: w / h,
        mid: door[Math.floor(door.length / 2)],
        highlight: door[Math.floor(door.length * 0.9)],
        edge: live[3],
      };
    });
    expect(result.aspect).toBeCloseTo(result.posterAspect, 1);
    expect(result.edge).toBe(0);
    expect(result.difference).toBeLessThan(7);
    expect(result.mid).toBeGreaterThan(36);
    expect(result.highlight - result.mid).toBeGreaterThan(25);
  });
}

test('each fleet member loads its own local mesh, paint and matching poster on demand', async ({ page }) => {
  test.setTimeout(100000);
  const requested: string[] = [];
  page.on('request', (req) => {
    const url = new URL(req.url());
    if (url.pathname.endsWith('.glb') || url.hostname.endsWith('tesla.com')) requested.push(url.pathname);
  });
  await install(page, true, variants());
  await page.goto(connectedUrl);
  const home = page.locator('.vehicle-home');
  await expect(home.locator('canvas')).toHaveAttribute('data-body', 'modely', { timeout: 18000 });
  expect(requested).toEqual(['/vehicle/modely.glb']);
  await home.tap();
  const live = page.locator('.vehicle-inspector.live canvas');
  const signatures = new Set<number>();
  for (const [i, [, , body, paint]] of bodies.entries()) {
    if (i > 0) await page.locator('.vehicle-sheet select').selectOption(String(i + 1));
    await expect(live).toHaveAttribute('data-body', body, { timeout: 15000 });
    await expect(live).toHaveAttribute('data-paint', paint);
    const origin = body === 'cybertruck' ? 'MIT' : localPosters[body] ? 'App 资源 · 仅本机预览' : 'CC BY 4.0';
    if (body === 'highland')
      await expect(page.locator('.vehicle-sheet .credit')).toContainText('RBLXSupercars / brandonleong28');
    await expect(page.locator('.vehicle-sheet .credit a')).toHaveText(origin);
    if (body === 'cybertruck') await expect(page.locator('.vehicle-sheet .credit')).toContainText('CyberUI');
    await expect(page.locator('.vehicle-inspector .car')).toHaveAttribute('data-body', body);
    await expect(page.locator('.vehicle-inspector .car')).toHaveAttribute('data-paint', paint);
    const length = () => live.evaluate((c: HTMLCanvasElement) => c.toDataURL().length);
    const frame = await length();
    expect(frame).toBeGreaterThan(2500);
    signatures.add(frame);
    await page.locator('.vehicle-inspector').focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(length).not.toBe(frame);
  }
  expect(signatures.size).toBe(bodies.length);
  expect(requested).toEqual(bodies.map(([, , b]) => '/vehicle/' + b + '.glb'));
  await page.keyboard.press('Escape');
  await expect(home.locator('canvas')).toHaveAttribute('data-body', 'roadster');
  await expect(home.locator('canvas')).toHaveAttribute('data-paint', 'cherry');
});

test('a late mesh cannot overwrite a newer vehicle or leak a preview to the Watch', async ({ page }) => {
  const fleet = variants();
  await page.addInitScript(() => {
    const w = window as any;
    w.snapshots = [];
    w.webkit = {
      messageHandlers: { vehicleSnapshot: { postMessage: (payload: any) => w.snapshots.push(payload) } },
    };
  });
  await install(page, true, fleet);
  let resume!: () => void;
  const hold = new Promise<void>((r) => {
    resume = r;
  });
  await page.route('**/vehicle/modelx.glb*', async (route) => {
    await hold;
    await route.continue().catch(() => {});
  });
  await page.goto(connectedUrl);
  await expect(page.locator('.vehicle-home.live')).toBeVisible({ timeout: 18000 });
  await page.locator('.vehicle-home').tap();
  const select = page.locator('.vehicle-sheet select');
  const live = page.locator('.vehicle-inspector.live canvas');
  await page.getByRole('button', { name: '快银' }).tap();
  await expect(live).toHaveAttribute('data-paint', 'silver');
  const waiting = page.waitForRequest('**/vehicle/modelx.glb*');
  await select.selectOption('2');
  await waiting;
  await expect(page.locator('.vehicle-inspector .car')).toHaveAttribute('data-body', 'modelx');
  await expect(page.locator('.vehicle-inspector canvas')).toHaveCount(0);
  await select.selectOption('5');
  await expect(live).toHaveAttribute('data-body', 'model3');
  resume();
  await expect(live).toHaveAttribute('data-paint', 'midnight');
  const snapshots = () => page.evaluate(() => (window as any).snapshots.filter((s: any) => s.battery));
  await expect
    .poll(async () => (await snapshots()).at(-1))
    .toMatchObject({ body: 'model3', paint: 'midnight', paintHex: '#666976' });
  expect(JSON.stringify(await snapshots())).not.toMatch(/5YJ|server\.example|local-testing-only|"silver"/);
  await select.selectOption('1');
  await expect(live).toHaveAttribute('data-body', 'modely');
  await expect(live).toHaveAttribute('data-paint', 'blue');
});

test('server metadata changes replace the local fallback, including unknown paints and cars', async ({
  page,
}) => {
  const fleet: Partial<Car>[] = [{ id: 1, model: 'S', exteriorColor: 'SignatureRed' }];
  await install(page, false, fleet);
  await page.goto(connectedUrl);
  const home = page.locator('.vehicle-home');
  await expect(home.locator('image')).toHaveAttribute('href', posterUrl('models', 2));
  await expect(home.locator('canvas')).toHaveCount(0);
  const refresh = () => page.getByRole('button', { name: '刷新车况' }).tap();
  fleet[0] = { id: 1, model: 'Y', exteriorColor: 'PB01' };
  await refresh();
  await expect(home.locator('image')).toHaveAttribute('href', posterUrl('juniper', 1));
  await expect(home.locator('.car')).toHaveAttribute('data-paint', 'glacier');
  fleet[0].exteriorColor = 'UnlistedOEM';
  await refresh();
  await expect(home.locator('.car')).toHaveAttribute('data-paint', 'neutral');
  await home.tap();
  await expect(page.locator('.vehicle-sheet')).toContainText('UnlistedOEM');
  await expect(page.locator('.paint-status')).toContainText('中性灰');
  await page.keyboard.press('Escape');
  fleet[0] = { id: 1, name: 'Model 3', model: 'unknown', exteriorColor: 'Red' };
  await refresh();
  await expect(home.locator('.vehicle-placeholder')).toBeVisible();
  await expect(home.locator('.car')).toHaveCount(0);
});

test('a missing model file uses the correct local render and retries when back online', async ({ page }) => {
  const fleet: Partial<Car>[] = [{ id: 1, model: 'X', exteriorColor: 'ObsidianBlack' }];
  await install(page, true, fleet);
  let requests = 0;
  await page.route('**/vehicle/modelx.glb*', (route) =>
    ++requests === 1 ? route.abort('failed') : route.continue()
  );
  await page.goto(connectedUrl);
  const art = page.locator('.vehicle-home');
  await expect.poll(() => requests).toEqual(1);
  await expect(art.locator('image')).toHaveAttribute('href', posterUrl('modelx', 3));
  await expect(art.locator('.car')).toHaveAttribute('data-paint', 'obsidian');
  await expect(art.locator('canvas')).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(art.locator('canvas')).toHaveAttribute('data-body', 'modelx', { timeout: 15000 });
  await expect(art.locator('canvas')).toHaveAttribute('data-paint', 'obsidian');
  fleet[0].exteriorColor = 'PPSW';
  await page.getByRole('button', { name: '刷新车况' }).tap();
  await expect(art.locator('canvas')).toHaveAttribute('data-paint', 'white');
  expect(requests).toEqual(2);
});

test('sparse charging days, one summary, six-week calendar and date drilldown', async ({ page }) => {
  const { state, calls } = await install(page);
  const dailyStats = [
    { date: '2025-12-31', energyAdded: 12.3, count: 1, pricedCount: 0, cost: 0, duration: 35 },
    { date: '2026-01-01', energyAdded: 0, count: 0, pricedCount: 0, cost: 0, duration: 0 },
    { date: '2026-03-01', energyAdded: 18.42, count: 2, pricedCount: 1, cost: 12.4, duration: 78 },
    { date: '2026-03-31', energyAdded: 0, count: 1, pricedCount: 1, cost: 0, duration: 1 },
  ];
  state.chargeResponse = (path) =>
    path.endsWith('charges/stats_summary')
      ? {
          data: {
            dailyStats,
            totalCount: 4,
            totalDuration: 114,
            totalEnergy: 30.72,
            totalCost: 12.4,
            locationStats: [{ location: '车库', totalEnergy: 30.72, count: 4, latitude: 0, longitude: 0 }],
          },
        }
      : undefined;
  await page.setViewportSize({ width: 320, height: 650 });
  await page.goto(
    '/charges?view=stats&start=2025-12-31&end=2026-03-31&backend=' +
      encodeURIComponent(api) +
      '&apikey=' +
      key
  );
  await expect(page.locator('.day-row')).toHaveCount(3);
  await expect(page.locator('.day-row:disabled')).toHaveCount(0);
  await expect(page.locator('.day-row').first()).toContainText('0.0');
  await expect(page.locator('.metric-tabs .stat').last()).toContainText('12.40');
  await page.locator('.metric-tabs .stat').last().tap();
  await expect(page.locator('.daily .between')).toContainText('已计费 2/4');
  await expect(page.locator('.day-row').nth(1)).toContainText('已计 1/2');
  await expect(page.locator('.day-row').last()).toContainText('—');
  const count = () => calls.filter((c) => c.path.endsWith('charges/stats_summary')).length;
  const before = count();
  await page.locator('.stats-view .disclosure').tap();
  await expect(page.locator('.charge-extras')).toBeVisible();
  await expect(page.locator('.charge-extras')).not.toContainText('总充电量');
  await expect(page.locator('.cal-grid .cal-day')).toHaveCount(31);
  await expect(page.locator('button.cal-day')).toHaveCount(2);
  await expect(page.locator('.place-ranking')).toContainText('车库');
  const march = page.locator('.charge-calendar');
  const visible = await march.evaluate((el) => {
    const box = el.getBoundingClientRect(),
      days = Array.from(el.querySelectorAll('.cal-day'));
    const first = days[0].getBoundingClientRect(),
      last = days[30].getBoundingClientRect();
    return (
      el.scrollWidth <= el.clientWidth + 1 &&
      first.left > box.left + box.width * 0.78 &&
      last.top >= first.top + 5 * first.height - 1 &&
      last.bottom < box.bottom
    );
  });
  expect(visible).toBe(true);
  await page.getByRole('button', { name: '上一个充电月份' }).tap();
  await expect(page.locator('button.cal-day')).toHaveAttribute('aria-label', /2025-12-31/);
  await page.getByRole('combobox', { name: '选择充电月份' }).selectOption('2026-03');
  expect(count()).toBe(before);
  await page.getByRole('button', { name: /2026-03-01.*18.42/ }).tap();
  await expect(page).toHaveURL(/charges\?preset=custom&start=2026-03-01&end=2026-03-01$/);
  await expect(page.locator('.entries .activity-row').first()).toBeVisible();
});

function pricingFixture() {
  const data = JSON.parse(readFileSync(resolve(base, 'api_v1_charges_id.json'), 'utf8')).data;
  data.location = '星河中心地下停车场, 晨光路, 科技园街道, 南山区, 深圳市, 广东省, 中国';
  data.endBatteryLevel = 80;
  const price: ChargePricing = {
    revision: 'v1',
    sourceLocation: data.location,
    latitude: data.latitude,
    longitude: data.longitude,
    originalCost: null,
    billableEnergy: 39.1,
    metered: true,
    active: false,
    sessionCost: null,
    fence: null,
  };
  const writes: PricingChange[] = [];
  const settings = { fail: 0 };
  const respond = (path: string, change?: PricingChange) => {
    if (path === 'charges/9') return { data };
    if (path !== 'charges/9/pricing') return;
    if (change) {
      writes.push(change);
      if (settings.fail) return { status: settings.fail, data: null };
      if (change.fence)
        price.fence = {
          ...change.fence,
          id: 1,
          latitude: data.latitude,
          longitude: data.longitude,
          distanceMeters: 0,
        };
      if (change.removeFence) price.fence = null;
      if (change.clearSessionCost) price.sessionCost = null;
      else if (change.sessionCost != null) price.sessionCost = change.sessionCost;
      price.revision = 'v' + (writes.length + 1);
      data.location = price.fence?.name ?? price.sourceLocation;
      data.cost =
        price.sessionCost ?? (price.fence?.pricePerKwh != null ? price.fence.pricePerKwh * 39.1 : undefined);
      data.costSource = price.sessionCost != null ? 'session' : price.fence ? 'fence' : undefined;
    }
    return { data: price };
  };
  return { respond, writes, price, settings };
}

test('single charging station, midnight, fence price, zero payment and restore', async ({ page }) => {
  const { state } = await install(page);
  const { respond, writes } = pricingFixture();
  state.chargeResponse = respond;
  await page.setViewportSize({ width: 375, height: 820 });
  await page.goto('/charges/9?backend=' + encodeURIComponent(api) + '&apikey=' + key);
  await expect(page.locator('.charge-session')).toBeVisible();
  await expect(page.locator('.stops,.soc-change')).toHaveCount(0);
  await expect(page.locator('.charge-timeline li')).toHaveCount(2);
  await expect(page.locator('.charge-timeline li').last()).toContainText('次日');
  await page.locator('.charge-place').tap();
  await expect(page.locator('.charge-place')).toHaveAttribute('aria-expanded', 'true');
  const edit = () => page.locator('.edit-pricing').tap();
  const save = page.locator('.pricing-form [type="submit"]');
  await edit();
  await page.getByRole('switch').tap();
  await page.locator('[name="name"]').fill(' 地库 ');
  const radius = page.locator('[name=radius]');
  await radius.fill('19');
  await expect(save).toBeDisabled();
  await radius.fill('150');
  const rate = page.locator('[name=price]');
  await rate.fill('0.23456');
  await expect(save).toBeDisabled();
  await rate.fill('0.85');
  await expect(page.locator('.price-preview b')).toContainText('33.24');
  await expect(page.locator('.pricing-form .leaflet-overlay-pane path').first()).toBeVisible();
  expect(writes).toHaveLength(0);
  await save.tap();
  await expect(page.locator('.charge-place')).toContainText('地库');
  await expect(page.locator('.charge-info')).toContainText('估算费用');
  expect(writes[0]).toEqual({ revision: 'v1', fence: { name: '地库', radius: 150, pricePerKwh: 0.85 } });
  await edit();
  await expect(radius).toHaveValue('150');
  await page.locator('[name=cost]').fill('0');
  await save.tap();
  await expect(page.locator('.charge-info')).toContainText('0.00');
  expect(writes[1]).toEqual({ revision: 'v2', sessionCost: 0 });
  await edit();
  await page.locator('.clear-price').tap();
  await page.getByRole('switch').tap();
  await expect(save).toBeDisabled();
  const confirmation = page.locator('.remove-fence input');
  await confirmation.tap();
  await expect(confirmation).toBeChecked();
  await save.tap();
  await expect(page.locator('.charge-place')).toContainText('星河中心');
  await expect(page.locator('.charge-info')).toContainText('未设置');
  expect(writes[2]).toEqual({ revision: 'v3', removeFence: true, clearSessionCost: true });
});

test('missing coordinates, network errors and stale edits never erase a charge', async ({ page }) => {
  const { state } = await install(page);
  const { respond, writes, price, settings } = pricingFixture();
  price.latitude = null;
  price.longitude = null;
  state.chargeResponse = respond;
  await page.goto('/charges/9?backend=' + encodeURIComponent(api) + '&apikey=' + key);
  await page.locator('.edit-pricing').tap();
  await expect(page.locator('.pricing-sheet')).toContainText('缺少定位');
  await expect(page.getByRole('switch')).toHaveCount(0);
  const cost = page.locator('input[name=cost]');
  const save = page.locator('.pricing-form [type=submit]');
  await cost.fill('-1');
  await expect(save).toBeDisabled();
  await cost.fill('12.34');
  settings.fail = 503;
  await save.tap();
  await expect(page.getByRole('alert')).toContainText('保存失败');
  await expect(cost).toHaveValue('12.34');
  settings.fail = 409;
  await save.tap();
  await expect(page.getByRole('alert')).toContainText('别处更新');
  await expect(save).toBeDisabled();
  await page.getByRole('button', { name: '重新载入' }).tap();
  await expect(cost).toHaveValue('');
  await page.keyboard.press('Escape');
  expect(writes).toHaveLength(2);
  await expect(page.locator('.charge-info')).toContainText('未设置');
});

test('liquid glass applies to sheets, close button, map controls and respects solid mode', async ({
  page,
  browserName,
}) => {
  await open(page);
  await expect(page.locator('html')).toHaveAttribute('data-glass', 'on');
  if (browserName === 'chromium') {
    await expect(page.locator('html')).toHaveAttribute('data-glass-optics', 'refract');
    await expect(page.locator('#lg-optics-defs filter')).toHaveCount(5);
    await expect(page.locator('.location .map-controls > .map-ctrl').first()).toHaveCSS(
      'backdrop-filter',
      /url\("#lg-opt-orb"\)/
    );
  } else {
    await expect(page.locator('html')).toHaveAttribute('data-glass-optics', 'css');
    await expect(page.locator('#lg-optics-defs')).toHaveCount(0);
  }
  await expect(page.locator('.location .map-controls > .map-ctrl').first()).toHaveCSS(
    'backdrop-filter',
    /blur/
  );
  await page.locator('.location .expand-map').tap();
  const dialog = page.locator('dialog.map-dialog[open]');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveCSS('backdrop-filter', /blur/);
  const closeBtn = dialog.locator('.sheet-close');
  await expect(closeBtn).toHaveCSS('backdrop-filter', /blur/);
  await closeBtn.tap();
  await expect(dialog).toHaveCount(0);
  await nav(page, '设置');
  await page.getByRole('button', { name: '不透明', exact: true }).tap();
  await expect(page.locator('html')).toHaveAttribute('data-glass', 'off');
  await expect(page.locator('html')).toHaveAttribute('data-glass-optics', 'css');
  await expect(page.locator('#lg-optics-defs')).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('data-material', 'solid');
  await page.getByRole('button', { name: '自动', exact: true }).tap();
  await expect(page.locator('html')).toHaveAttribute('data-glass', 'on');
});

test('non-Mac native shells use optical refraction and Android gets glass tab bar, while Mac stays on WebKit CSS glass', async ({
  page,
  browserName,
}) => {
  await page.addInitScript(() => {
    (window as any).cyberNative = 'android';
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await expect(page.locator('html')).toHaveAttribute('data-material', 'glass');
  await expect(page.locator('.narrow .tabs .lens')).toHaveCount(1);
  if (browserName === 'chromium') {
    await expect(page.locator('html')).toHaveAttribute('data-glass-optics', 'refract');
    await expect(page.locator('.narrow .tabs')).toHaveCSS('backdrop-filter', /url\("#lg-opt-bar"\)/);
  }
  await nav(page, '设置');
  await page.getByRole('button', { name: '不透明', exact: true }).tap();
  await expect(page.locator('html')).toHaveAttribute('data-material', 'android');
  await expect(page.locator('html')).toHaveAttribute('data-glass', 'off');

  // Verify Mac native WebKit never activates Blink-only SVG backdrop-filter URLs
  await page.addInitScript(() => {
    (window as any).cyberNative = 'mac';
  });
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-glass-optics', 'css');
  await expect(page.locator('#lg-optics-defs')).toHaveCount(0);
});

test('map external jump opens default maps app for OpenStreetMap and AMap when selected', async ({ page }) => {
  const { settings } = await open(page);
  await page.route('https://webapi.amap.com/maps**', (r) =>
    r.fulfill({
      contentType: 'application/javascript',
      body: 'window.AMap={Map:function(){return{add:function(){},setFitView:function(){},setZoomAndCenter:function(){},zoomIn:function(){},zoomOut:function(){},resize:function(){},destroy:function(){}}},Marker:function(){},Pixel:function(){},Polyline:function(){},Circle:function(){},CircleMarker:function(){}};window.___onAPILoaded()',
    })
  );

  // Default OpenStreetMap mode -> system default map link (Apple Maps on macOS/iOS or OSM on Linux/Windows)
  const homeOpen = page.locator('.location .map-open');
  await expect(homeOpen).toBeVisible();
  await expect(homeOpen).toHaveAttribute('aria-label', '在地图 App 中打开');
  const defaultHref = await homeOpen.getAttribute('href');
  expect(defaultHref).toMatch(/^https:\/\/(maps\.apple\.com\/\?|www\.openstreetmap\.org\/\?mlat=)/);

  // Expanded map dialog also exposes the labeled open-map pill
  await page.locator('.location .expand-map').tap();
  const dialogOpen = page.locator('dialog.map-dialog .map-open-pill');
  await expect(dialogOpen).toBeVisible();
  await expect(dialogOpen).toHaveAttribute('href', defaultHref!);
  await page.locator('dialog.map-dialog .sheet-close').tap();

  // Manually select AMap in settings
  await nav(page, '设置');
  await page.getByRole('button', { name: /高德地图 API Key/ }).first().tap();
  await page.locator('#amapKey').fill('map-test-valid');
  await page.locator('dialog .primary').tap();
  await expect(page.locator('dialog')).toHaveCount(0);
  expect(settings.mapType).toBe('amap');

  // Back on Home -> jump button now targets AMap with GCJ-02 & callnative=1
  await nav(page, '车况');
  await expect(homeOpen).toHaveAttribute('aria-label', '在高德地图中打开');
  const amapHref = await homeOpen.getAttribute('href');
  expect(amapHref).toContain('https://uri.amap.com/marker?');
  expect(amapHref).toContain('coordinate=gaode');
  expect(amapHref).toContain('callnative=1');

  // Drive detail also has the AMap jump button labeled with destination
  await nav(page, '驾驶');
  await page.locator('.entries .activity-row').first().tap();
  const driveOpen = page.locator('.detail-map .map-open');
  await expect(driveOpen).toBeVisible();
  await expect(driveOpen).toHaveAttribute('href', /https:\/\/uri\.amap\.com\/marker\?/);
});

test('native map bridges receive structured payloads for default maps and AMap', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as any;
    w.cyberNative = 'ios';
    w.mapOpens = [];
    w.webkit = {
      messageHandlers: {
        cyberTabs: { postMessage: () => {} },
        openMap: { postMessage: (payload: unknown) => w.mapOpens.push(payload) },
      },
    };
  });
  await open(page);
  const homeOpen = page.locator('.location .map-open');
  await expect(homeOpen).toBeVisible();
  await homeOpen.tap();
  await expect
    .poll(() => page.evaluate(() => (window as any).mapOpens.at(-1)))
    .toMatchObject({ provider: 'default' });
  const first = await page.evaluate(() => (window as any).mapOpens.at(-1));
  expect(typeof first.lat).toBe('number');
  expect(typeof first.lon).toBe('number');
  expect(typeof first.gcjLat).toBe('number');
  expect(typeof first.gcjLon).toBe('number');
});

test('segmented controls never clip or overflow their text across viewports and languages', async ({
  page,
}) => {
  await open(page);
  const checkSegments = async (where: string) => {
    const broken = await page.evaluate(() => {
      const issues: string[] = [];
      for (const el of document.querySelectorAll('.seg, .seg button')) {
        const rect = el.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) continue;
        if (el.scrollWidth > el.clientWidth + 1) {
          issues.push(`${el.tagName}:${(el.textContent || '').trim()}:${el.scrollWidth}>${el.clientWidth}`);
        }
        if (el.tagName === 'BUTTON') {
          const range = document.createRange();
          range.selectNodeContents(el);
          const tr = range.getBoundingClientRect();
          if (tr.right > rect.right + 1 || tr.left < rect.left - 1) {
            issues.push(`box:${(el.textContent || '').trim()}`);
          }
        }
      }
      return issues;
    });
    expect(broken, where).toEqual([]);
  };

  for (const [w, h] of [
    [320, 640],
    [390, 844],
    [1280, 820],
  ]) {
    await page.setViewportSize({ width: w, height: h });
    await expect(page.locator('.battery-health-card')).toBeVisible();
    await expect(page.locator('.sleep-health-card')).toBeVisible();
    await checkSegments(`zh home ${w}`);
    await nav(page, '驾驶');
    await page.getByRole('button', { name: '统计', exact: true }).tap();
    await expect(page.locator('.temp-eff-card')).toBeVisible();
    await expect(page.locator('.habit-heatmap-card')).toBeVisible();
    await checkSegments(`zh drive stats ${w}`);
    await nav(page, '充电');
    await page.getByRole('button', { name: '记录', exact: true }).tap();
    if (w < 750) await page.locator('.entries .activity-row').first().tap();
    await expect(page.locator('.detail-content.charge .seg')).toBeVisible();
    await checkSegments(`zh charge ${w}`);
    if (w < 750) await page.locator('.back').tap();
    await nav(page, '设置');
    await expect(page.locator('.prefs')).toBeVisible();
    await checkSegments(`zh settings ${w}`);
    await nav(page, w < 750 ? '车况' : '车辆概览');
  }
});

test('switching language auto-selects default currency and global currencies/languages work independently', async ({
  page,
}) => {
  const { settings } = await open(page);
  await nav(page, '设置');
  await expect(page.locator('.pref-row').filter({ hasText: '语言' })).toContainText('简体中文');
  await expect(page.locator('.pref-row').filter({ hasText: '货币' })).toContainText('¥ CNY');

  // Switch to English -> auto-switches currency to USD ($)
  await page.locator('.pref-row').filter({ hasText: '语言' }).tap();
  await page.locator('dialog .locale-option').filter({ hasText: 'English' }).tap();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('.pref-row').filter({ hasText: 'Currency' })).toContainText('$ USD');
  expect(settings.language).toBe('en');
  expect(settings.currency).toBe('USD');

  // Charge stats unit now displays USD
  await nav(page, 'Charging');
  await page.getByRole('button', { name: 'Stats', exact: true }).tap();
  await expect(page.locator('.metric-tabs .stat').last()).toContainText('Cost');
  await page.locator('.metric-tabs .stat').last().tap();
  await expect(page.locator('.daily small')).toContainText('USD');

  // Switch to Japanese -> auto-switches currency to JPY & translates UI
  await nav(page, 'Settings');
  await page.locator('.pref-row').filter({ hasText: 'Language' }).tap();
  await page.locator('dialog .locale-option').filter({ hasText: '日本語' }).tap();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  await expect(page.locator('.pref-row').filter({ hasText: '通貨' })).toContainText('¥ JPY');

  // Switch to German -> auto-switches currency to EUR
  await page.locator('.pref-row').filter({ hasText: '言語' }).tap();
  await page.locator('dialog .locale-option').filter({ hasText: 'Deutsch' }).tap();
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page.locator('.pref-row').filter({ hasText: 'Währung' })).toContainText('€ EUR');

  // Override currency independently to GBP without changing language
  await page.locator('.pref-row').filter({ hasText: 'Währung' }).tap();
  await page.locator('dialog .locale-option').filter({ hasText: 'GBP' }).tap();
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page.locator('.pref-row').filter({ hasText: 'Währung' })).toContainText('£ GBP');
  expect(settings.currency).toBe('GBP');
});

test('sheets do not focus the close button by default while keeping keyboard navigation', async ({
  page,
  browserName,
}) => {
  await open(page);

  const assertNoCloseFocus = async () => {
    const dialog = page.locator('dialog.cy-sheet[open]');
    await expect(dialog).toBeVisible();
    const state = await dialog.evaluate((el) => {
      const close = el.querySelector<HTMLElement>('.sheet-close');
      return {
        activeIsDialog: document.activeElement === el,
        activeIsClose: document.activeElement === close,
        closeFocusVisible: close ? close.matches(':focus-visible') : false,
        dialogOutlineStyle: getComputedStyle(el).outlineStyle,
      };
    });
    expect(state.activeIsDialog).toBe(true);
    expect(state.activeIsClose).toBe(false);
    expect(state.closeFocusVisible).toBe(false);
    expect(state.dialogOutlineStyle).toBe('none');
    return dialog;
  };

  // Date filter sheet on Drives page
  await nav(page, '驾驶');
  await page.locator('.head-actions .pill').tap();
  let dialog = await assertNoCloseFocus();
  if (browserName === 'chromium') {
    await page.keyboard.press('Tab');
    await expect(dialog.locator('.sheet-close')).toBeFocused();
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);

  // Vehicle details sheet on Home page
  await nav(page, '车况');
  await page.locator('.title-info').tap();
  dialog = await assertNoCloseFocus();
  await dialog.locator('.sheet-close').tap();
  await expect(page.locator('dialog[open]')).toHaveCount(0);

  // Settings sheets (Language & Appearance)
  await nav(page, '设置');
  await page.locator('.pref-row').filter({ hasText: '语言' }).tap();
  dialog = await assertNoCloseFocus();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);

  await page.locator('.pref-row').filter({ hasText: '主题与背景' }).tap();
  dialog = await assertNoCloseFocus();
  await dialog.locator('.sheet-close').tap();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
});
