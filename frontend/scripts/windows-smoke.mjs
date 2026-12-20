// Use Playwright's CDP client against the installed WebView2 control. No browser download needed.
import { chromium, expect } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const debug = 'http://127.0.0.1:9222';
const origin = 'https://watt-a-drive.example';
const backend = 'https://fixture.example';
const preview = join(process.env.LOCALAPPDATA, 'Watt a Drive', 'launch.json');
const key = 'local-smoke-test';
const fixture = name => JSON.parse(readFileSync(
  new URL('../../backend/internal/middleware/mock_data/api_v1_' + name + '.json', import.meta.url), 'utf8'
));
const headers = {
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Headers': 'Content-Type, X-API-Key',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
};

await expect.poll(async () => {
  try { return (await fetch(debug + '/json/version', { signal: AbortSignal.timeout(1000) })).ok; }
  catch { return false; }
}, { timeout: 45000 }).toBe(true);
const browser = await chromium.connectOverCDP(debug);
try {
  const dashboard = () => browser.contexts()[0].pages().find(p => p.url().startsWith(origin + '/index.html'));
  await expect.poll(() => !!dashboard(), { timeout: 20000 }).toBe(true);
  const page = dashboard();
  const errors = [];
  page.on('pageerror', e => errors.push(e.stack || e.message));
  // Exercise the map lifecycle without depending on a public tile server.
  await page.route('https://tiles.openfreemap.org/**', route => route.fulfill({
    headers: { 'Access-Control-Allow-Origin': '*' },
    json: { version: 8, sources: {}, layers: [] },
  }));
  await page.route('https://tile.openstreetmap.org/**', route => route.fulfill({
    contentType: 'image/png',
    body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAFAgH/YNfmzgAAAABJRU5ErkJggg==', 'base64'),
  }));
  await page.route(backend + '/api/v1/**', route => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (request.headers()['x-api-key'] !== key) return route.fulfill({ status: 401, headers });
    const path = new URL(request.url()).pathname.slice('/api/v1/'.length);
    const reply = json => route.fulfill({ headers, json });
    if (path === 'auth/test') return reply({ status: 'ok' });
    if (path === 'background-image' || path === 'background-image/hash') {
      return reply({ code: 0, data: { hash: '', image: '', originalImage: '' } });
    }
    if (path === 'stats/database-size') return reply({ code: 0, data: { sizeBytes: 2480000000 } });
    return reply(fixture(path.replace(/\/\d+/g, '/id').replaceAll('/', '_')));
  });
  await expect(page.locator('html')).toHaveAttribute('data-platform', 'windows', { timeout: 15000 });
  await expect(page.locator('.cfg-heading button')).toHaveCount(0);
  await page.locator('#serverURL').fill(backend);
  await page.locator('#serverKey').fill('incorrect');
  await page.locator('.cfg-form .primary').click();
  await expect(page.getByRole('alert')).toContainText(/API key/i);
  await page.locator('#serverKey').fill(key);
  await page.locator('.cfg-form .primary').click();
  await expect(page.locator('.hero .soc')).toHaveText('28%', { timeout: 15000 });
  await expect.poll(() => existsSync(preview)).toBe(true);
  const saved = readFileSync(preview, 'utf8');
  expect(JSON.parse(saved).battery).toBe(28);
  expect(saved).not.toMatch(/fixture\.example|local-smoke-test|MOCKVIN|apiKey/);
  await page.reload();
  await expect(page.locator('.hero .soc')).toHaveText('28%');
  await expect(page.locator('.leaflet-container')).toBeVisible({ timeout: 15000 });
  await page.keyboard.press('Control+4');
  await expect(page).toHaveURL(/\/index\.html#\/settings$/);
  await expect(page.locator('.storage-size')).toContainText('2.48');
  await page.getByText('服务器地址', { exact: true }).click();
  await page.getByRole('button', { name: '移除服务器' }).click();
  await page.getByRole('button', { name: '确认移除' }).click();
  await expect(page.locator('.onboarding')).toBeVisible();
  await expect.poll(() => existsSync(preview)).toBe(false);
  expect(errors).toEqual([]);
  console.log('Verified native routing, authentication, live dashboard, preview, reload and server removal');
} finally {
  await browser.close();
}
