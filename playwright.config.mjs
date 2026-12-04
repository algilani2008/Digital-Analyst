import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:3105';

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.mjs',
  workers: 1,
  use: {
    baseURL,
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure'
  },
  webServer: {
    command: 'node server/app.mjs',
    url: baseURL + '/api/health',
    env: { HOST: '127.0.0.1', PORT: '3105', DATABASE_PATH: ':memory:', APP_ORIGIN: baseURL }
  }
});
