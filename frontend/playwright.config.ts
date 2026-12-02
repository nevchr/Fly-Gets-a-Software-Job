import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './qa/tests',
  globalSetup: './qa/build.ts',
  fullyParallel: true,
  workers: 2,
  preserveOutput: 'failures-only',
  retries: 0,
  forbidOnly: !!process.env.CI,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    reducedMotion: 'reduce',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox-smoke', grep: /@smoke/, use: { browserName: 'firefox' } },
  ],
})
