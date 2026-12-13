import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end configuration. Browsers are not installed in the assessment
 * environment; run `npx playwright install chromium` before executing.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'e2e-report' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off'
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'npm --prefix apps/api run dev',
      url: 'http://localhost:4000/api/v1/health',
      reuseExistingServer: true,
      timeout: 120_000,
      env: { NODE_ENV: 'test', DB_PATH: './e2e.db' }
    },
    {
      command: 'npm --prefix apps/web run dev',
      url: 'http://localhost:3000',
      reuseExistingServer: true,
      timeout: 120_000,
      env: { NEXT_PUBLIC_API_BASE_URL: 'http://localhost:4000/api/v1' }
    }
  ]
});
