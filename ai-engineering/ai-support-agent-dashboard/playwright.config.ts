import { defineConfig, devices } from '@playwright/test';

// Run `npm run build && npm run build:demo` first; the smoke tests use the production builds.
const chrome = process.env.CHROME_PATH ? { launchOptions: { executablePath: process.env.CHROME_PATH } } : {};

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { trace: 'retain-on-failure', ...devices['Desktop Chrome'], ...chrome },
  projects: [
    { name: 'live', testMatch: /live\.spec\.ts/, use: { baseURL: 'http://localhost:4310' } },
    { name: 'static-demo', testMatch: /demo\.spec\.ts/, use: { baseURL: 'http://localhost:4311' } },
  ],
  webServer: [
    { command: 'node dist/server/server/index.js', url: 'http://localhost:4310/api/health', env: { PORT: '4310' }, reuseExistingServer: !process.env.CI },
    { command: 'npx vite preview --mode demo --port 4311 --strictPort', url: 'http://localhost:4311', reuseExistingServer: !process.env.CI },
  ],
});
