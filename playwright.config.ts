import { defineConfig, devices } from '@playwright/test';

// SLOWMO=<ms> slows every browser action down so a headed run can be followed by eye
// (see `npm run test:watch`). It is 0 for normal and CI runs.
const slowMo = Number(process.env.SLOWMO || 0);

export default defineConfig({
  testDir: 'tests',
  // One test at a time, in file order: the suite reads top to bottom like the test plan.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 7_000 },
  // CI uploads playwright-report/ when tests fail; locally the list reporter plus the HTML
  // report (`npm run test:report`) is enough
  reporter: process.env.CI
    ? [['github'], ['list'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    launchOptions: { slowMo },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'], viewport: { width: 1280, height: 800 } },
    },
    {
      // Safari's engine: what every browser on an iPhone uses
      name: 'webkit',
      use: { ...devices['Desktop Safari'], viewport: { width: 1280, height: 800 } },
    },
  ],
  webServer: {
    command: 'npx http-server -p 4173 -s .',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
  },
});
