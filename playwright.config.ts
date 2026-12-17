import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  use: { baseURL: 'http://localhost:4173', trace: 'on-first-retry' },
  webServer: {
    command: 'npx http-server -p 4173 -s .',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
  },
  retries: process.env.CI ? 1 : 0,
  // CI uploads playwright-report/ when tests fail; locally a plain list is enough
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
});