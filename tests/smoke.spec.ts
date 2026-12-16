import { test, expect, Page } from '@playwright/test';

// Skip the welcome popup for all tests (except the one that tests it)
async function openApp(page: Page) {
  await page.addInitScript(() => localStorage.setItem('onboarding-seen', '1'));
  await page.goto('/');
  await expect(page.locator('#map-svg')).toBeVisible();
}

test('welcome popup shows on first visit and can be dismissed', async ({ page }) => {
  await page.goto('/');
  const welcome = page.locator('#welcome-overlay');
  await expect(welcome).toHaveClass(/open/);
  await page.getByRole('button', { name: /Got it/ }).click();
  await expect(welcome).not.toHaveClass(/open/);

  await page.reload();
  await expect(welcome).not.toHaveClass(/open/);
});

test('map loads with countries', async ({ page }) => {
  await openApp(page);
  await expect(page.locator('#map-svg #fr')).toBeAttached();
});

test('clicking a country opens the add-film modal', async ({ page }) => {
  await openApp(page);
  await page.locator('#map-svg #fr path.mainland').click();

  const modal = page.locator('#modal-overlay');
  await expect(modal).toHaveClass(/open/);
  await expect(modal).toContainText('No film added yet for France');

  await modal.getByRole('button', { name: 'Add film', exact: true }).click();
  await expect(page.locator('#f-title')).toBeVisible();
  await expect(page.locator('#f-title')).toBeFocused();
});
test('custom film is saved and survives a reload', async ({ page }) => {
  await openApp(page);
  await page.locator('#map-svg #fr path.mainland').click();
  const modal = page.locator('#modal-overlay');
  await modal.getByRole('button', { name: 'Add film', exact: true }).click();

  await page.locator('#f-title').fill('My Custom Film');
  await page.locator('button.save').click();

  await expect(modal).toContainText('My Custom Film');
  await expect(modal.getByRole('button', { name: '+ Add another film' })).toBeVisible();

  const stored = await page.evaluate(() => localStorage.getItem('movie:fr'));
  expect(JSON.parse(stored!).movies[0].title).toBe('My Custom Film');

  await page.reload();
  await page.locator('#map-svg #fr path.mainland').click();
  await expect(modal).toContainText('My Custom Film');
});

test('search suggests films from the local database', async ({ page }) => {
  await openApp(page);
  await page.locator('#map-svg #fr path.mainland').click();
  await page.locator('#modal-overlay')
    .getByRole('button', { name: 'Add film', exact: true }).click();

  await page.locator('#f-title').fill('Amélie');
  const firstHit = page.locator('#suggest-dropdown .suggest-item').first();
  await expect(firstHit).toBeVisible({ timeout: 15_000 });
  await expect(firstHit).toContainText('Amélie');
});