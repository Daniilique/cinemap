import { test as base, expect } from '@playwright/test';
import { CinemapApp } from './cinemap';

/**
 * Every spec imports `test` from here. It adds:
 * - `app`: the CinemapApp page object for the test's page;
 * - a guard that fails the test if the page throws an uncaught error.
 */
export const test = base.extend<{ app: CinemapApp; failOnPageErrors: void }>({
  app: async ({ page }, use) => {
    await use(new CinemapApp(page));
  },
  failOnPageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await use();
      expect(errors, 'uncaught errors in the page').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
export { tc } from './cases';
