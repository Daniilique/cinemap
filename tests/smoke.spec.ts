import { test, expect } from '@playwright/test';

test('map loads with countries', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#map-svg')).toBeVisible();
  await expect(page.locator('#map-svg #fr')).toBeAttached();
});