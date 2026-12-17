import { test, expect } from '@playwright/test';
import { openApp, mockNetwork, PICKS } from './helpers';

test('Reset asks for confirmation, and Cancel or Esc keep every pick', async ({ page }) => {
  await openApp(page, PICKS);
  const dialog = page.locator('#reset-overlay');

  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(dialog).toHaveClass(/open/);
  await expect(page.locator('#reset-summary')).toHaveText('2 films across 2 countries');
  await expect(page.locator('#reset-cancel')).toBeFocused(); // safe default

  await page.locator('#reset-cancel').click();
  await expect(dialog).not.toHaveClass(/open/);

  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(dialog).not.toHaveClass(/open/);

  await expect(page.locator('#map-svg #fr')).toHaveClass(/has-movie/);
  expect(await page.evaluate(() => localStorage.getItem('movie:fr'))).not.toBeNull();
});

test('confirming Reset clears the map, the list and storage', async ({ page }) => {
  await openApp(page, PICKS);
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await page.getByRole('button', { name: 'Reset map' }).click();

  await expect(page.locator('#reset-overlay')).not.toHaveClass(/open/);
  await expect(page.locator('#map-svg .has-movie')).toHaveCount(0);
  await expect(page.locator('#progress-count')).toHaveText('0');
  await expect(page.getByRole('button', { name: 'Reset', exact: true })).toBeDisabled();
  expect(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('movie:')))).toEqual([]);

  await page.locator('#view-btn-list').click();
  await expect(page.locator('#list-body .list-row.picked')).toHaveCount(0);

  // Stays empty when the app is opened again. A fresh tab shares localStorage but not
  // openApp's init script, which would re-seed the picks on a plain reload.
  const again = await page.context().newPage();
  await mockNetwork(again);
  await again.goto('/');
  await expect(again.locator('#map-svg')).toBeVisible();
  await expect(again.locator('#map-svg .has-movie')).toHaveCount(0);
});

test('Reset is disabled when there are no picks', async ({ page }) => {
  await openApp(page);
  await expect(page.getByRole('button', { name: 'Reset', exact: true })).toBeDisabled();
});
