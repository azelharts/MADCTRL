import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4381';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  workers: 2,
  retries: 0,
  timeout: 30_000,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    channel: process.env.PW_CHANNEL || (process.platform === 'win32' && !process.env.CI ? 'chrome' : undefined),
    viewport: { width: 1440, height: 960 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    serviceWorkers: 'block',
    actionTimeout: 5_000,
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4381 --strictPort',
    url: baseURL,
    reuseExistingServer: false,
  },
});
