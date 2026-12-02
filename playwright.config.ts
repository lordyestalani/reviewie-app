import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  outputDir: './.local/playwright',
  timeout: 45_000,
  workers: 1,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://127.0.0.1:4173',
    launchOptions: {
      executablePath: process.env.REVIEWIE_CHROMIUM_EXECUTABLE,
    },
  },
  webServer: {
    command: 'npm run dev:web -- --port 4173 --bypass-lock',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: true,
  },
});
