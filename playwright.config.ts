import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  timeout: 20_000,
  use: { baseURL: 'http://127.0.0.1:4181', channel: 'chrome', viewport: { width: 1200, height: 860 }, launchOptions: { args: ['--use-angle=metal', '--autoplay-policy=no-user-gesture-required'] } },
  webServer: { command: 'PORT=4181 bun run scripts/serve.ts', url: 'http://127.0.0.1:4181/bare.html', reuseExistingServer: false },
});
