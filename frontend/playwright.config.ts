import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  timeout: 45000,
  expect: { timeout: 7000 },
  workers: 2,
  use: {
    baseURL: 'http://127.0.0.1:5199',
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    hasTouch: true,
    viewport: { width: 402, height: 874 },
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', channel: process.env.CHROME_CHANNEL } },
    { name: 'webkit', use: { browserName: 'webkit', isMobile: true, deviceScaleFactor: 2 } },
  ],
  webServer: {
    command:
      'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5199 --strictPort' +
      (process.env.CYBERUI_TEST_PERSONAL === '1' ? ' --outDir build/personal' : ''),
    url: 'http://127.0.0.1:5199',
    reuseExistingServer: false,
  },
});
