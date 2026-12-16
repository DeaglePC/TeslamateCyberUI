// Rebuild local fallbacks from the shipping camera, lighting and paint catalog.
// Run in frontend with Playwright Chromium installed or CHROME_CHANNEL=chrome.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const personal = process.argv.includes('--personal');
const output = new URL(personal ? '../.local-vehicles/' : '../src/vehicle/', import.meta.url);
const models = new URL(personal ? '../.local-vehicles/vehicle/' : '../public/vehicle/', import.meta.url);
const server = await createServer({
  configFile: fileURLToPath(new URL('../vite.config.ts', import.meta.url)),
  mode: personal ? 'prepare-personal' : 'development',
  server: { host: '127.0.0.1', port: 5247, open: false },
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL });
  const page = await browser.newPage();
  await page.route('**/poster.html', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Vehicle posters</title>' })
  );
  await page.goto(new URL('/poster.html', server.resolvedUrls.local[0]).href);
  const { keys, groups, catalog } = await page.evaluate(async () => {
    const { Studio } = await import('/src/vehicle/studio.ts');
    const { catalog } = await import('/src/vehicle/model.ts');
    const { paints, posterGroups } = await import('/src/vehicle/paint.ts');
    const ids = posterGroups.flat();
    if (new Set(ids).size !== ids.length || Object.keys(paints).some((p) => !ids.includes(p)))
      throw new Error('Each paint needs one matching poster frame');
    window.studio = new Studio();
    return { keys: Object.keys(catalog), groups: posterGroups, catalog };
  });
  const manifest = new URL('posters.json', output);
  const subset = process.argv.slice(2).filter((value) => value !== '--personal');
  const expected = JSON.parse(await readFile(new URL('catalog.json', output), 'utf8'));
  if (personal && !subset.length) subset.push(...Object.keys(expected));
  const posters = subset.length ? JSON.parse(await readFile(manifest, 'utf8')) : {};
  for (const body of subset.length ? subset : keys) {
    if (!keys.includes(body) || !expected[body]) throw new Error('Unknown model ' + body);
    if (
      catalog[body].revision !== expected[body].revision ||
      catalog[body].license !== expected[body].license
    )
      throw new Error('Vehicle catalog mismatch for ' + body);
    const aspect = await page.evaluate(async (body) => {
      await window.studio.select(body);
      return window.studio.posterAspect;
    }, body);
    const width = 640;
    const height = Math.round(width / aspect);
    const hash = createHash('sha256');
    for (const [index, rows] of groups.entries()) {
      const data = await page.evaluate(
        ({ rows, width, height }) => {
          const studio = window.studio;
          const sheet = document.createElement('canvas');
          sheet.width = width;
          sheet.height = height * rows.length;
          const ctx = sheet.getContext('2d');
          ctx.imageSmoothingQuality = 'high';
          for (const [row, paint] of rows.entries()) {
            studio.finish(paint);
            studio.draw(width, height, 2);
            ctx.drawImage(studio.canvas, 0, row * height, width, height);
            const pixels = ctx.getImageData(0, row * height, width, height).data;
            let coverage = 0;
            for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 200) coverage++;
            if (coverage < width * height * 0.08) throw new Error('Empty render ' + paint);
          }
          return sheet.toDataURL('image/webp', 0.9);
        },
        { rows, width, height }
      );
      if (!data.startsWith('data:image/webp;base64,')) throw new Error('WebP encoding unavailable');
      const bytes = Buffer.from(data.split(',')[1], 'base64');
      hash.update(bytes);
      await writeFile(new URL(`${body}-${index}.webp`, models), bytes);
    }
    posters[body] = { width, height, revision: hash.digest('hex').slice(0, 12) };
    console.log('Rendered', body, groups.flat().length, 'paints');
  }
  await writeFile(manifest, JSON.stringify(posters, null, 2) + '\n');
} finally {
  await browser?.close();
  await server.close();
}
