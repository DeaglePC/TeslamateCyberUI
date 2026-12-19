import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'allow' });

test('the offline shell skips optional renderers and caches 3D on demand', async ({ page, context }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller, undefined, { timeout: 12000 });
  const cached = () =>
    page.evaluate(async () => {
      const entries = await Promise.all(
        (await caches.keys()).map(async (name) => (await caches.open(name)).keys())
      );
      return entries.flat().map((req) => new URL(req.url).pathname);
    });
  const shell = await cached();
  expect(shell).toContain('/index.html');
  expect(shell.filter((p) => /\/(studio|echarts-vendor|VectorTiles)-|\.glb$/.test(p))).toEqual([]);

  const preview = page.locator('.welcome-vehicle');
  await preview.tap();
  await expect(preview.locator('canvas')).toBeVisible({ timeout: 18000 });
  await expect.poll(cached).toContain('/vehicle/highland.glb');
  await context.setOffline(true);
  await page.reload();
  await preview.tap();
  await expect(preview.locator('canvas')).toBeVisible({ timeout: 18000 });
});
