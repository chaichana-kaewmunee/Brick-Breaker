import { defineConfig } from '@playwright/test';
import { e2eDatabasePath } from './tests/e2e/database';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.e2e.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  reporter: 'list',
  globalTeardown: './tests/e2e/globalTeardown.ts',
  use: {
    baseURL: 'http://127.0.0.1:5174',
    browserName: 'chromium',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'bun --hot src/server/index.ts',
      url: 'http://127.0.0.1:3002/api/health',
      env: {
        E2E_TESTS: 'true',
        PORT: '3002',
        SQLITE_PATH: e2eDatabasePath,
      },
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: 'vite --host 127.0.0.1 --port 5174 --strictPort --mode e2e',
      url: 'http://127.0.0.1:5174',
      env: { VITE_E2E_TESTS: 'true' },
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
});
