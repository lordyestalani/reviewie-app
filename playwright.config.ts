import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.REVIEWIE_E2E_PORT ?? 4173);
if (!Number.isSafeInteger(port) || port < 1024 || port > 65535) {
  throw new Error('REVIEWIE_E2E_PORT must be an integer from 1024 to 65535');
}
const url = 'http://127.0.0.1:' + port;

export default defineConfig({
  testDir: './e2e',
  outputDir: './.local/playwright',
  timeout: 45_000,
  workers: 1,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: url,
    launchOptions: {
      executablePath: process.env.REVIEWIE_CHROMIUM_EXECUTABLE,
    },
  },
  webServer: {
    command: 'npm run dev:web -- --port ' + port + ' --bypass-lock',
    url,
    reuseExistingServer: !process.env.REVIEWIE_E2E_PORT,
  },
});
