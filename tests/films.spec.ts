import { test, expect } from '@playwright/test';
import { openApp, country, Picks } from './helpers';

const TWO_FILMS_IN_FRANCE: Picks = {
  fr: {
    movies: [
      { id: 'a', title: 'Amélie', year: '2001', director: '', posterUrl: '' },
      { id: 'b', title: 'La Haine', year: '1995', director: '', posterUrl: '' },
    ],
    favoriteId: 'a',
  },
};

test('country with a film is highlighted on the map', async ({ page }) => {
  await openApp(page, TWO_FILMS_IN_FRANCE);
  await expect(page.locator('#map-svg #fr')).toHaveClass(/has-movie/);
  await expect(page.locator('#map-svg #de')).not.toHaveClass(/has-movie/);
});

test('starring a film makes it the favourite', async ({ page }) => {
  await openApp(page, TWO_FILMS_IN_FRANCE);
  await country(page, 'fr').click();
  const modal = page.locator('#modal-overlay');

  await expect(modal.locator('.movie-title')).toHaveText('Amélie');

  await modal.locator('.movie-row', { hasText: 'La Haine' }).locator('.star-btn').click();

  await expect(modal.locator('.movie-title')).toHaveText('La Haine');
  await expect(modal.locator('.movie-row', { hasText: 'La Haine' }).locator('.star-btn')).toHaveClass(/active/);

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('movie:fr')!));
  expect(stored.favoriteId).toBe('b');
});

test('removing the favourite promotes the next film', async ({ page }) => {
  await openApp(page, TWO_FILMS_IN_FRANCE);
  await country(page, 'fr').click();
  const modal = page.locator('#modal-overlay');

  await modal.locator('.movie-row', { hasText: 'Amélie' }).locator('.row-remove').click();

  await expect(modal.locator('.movie-row')).toHaveCount(1);
  await expect(modal.locator('.movie-title')).toHaveText('La Haine');
});

test('removing the last film clears the country', async ({ page }) => {
  await openApp(page, {
    fr: { movies: [{ id: 'a', title: 'Amélie', year: '', director: '', posterUrl: '' }], favoriteId: 'a' },
  });
  await country(page, 'fr').click();
  const modal = page.locator('#modal-overlay');

  await modal.locator('.row-remove').click();

  await expect(modal).toContainText('No film added yet for France');
  await expect(page.locator('#map-svg #fr')).not.toHaveClass(/has-movie/);
  expect(await page.evaluate(() => localStorage.getItem('movie:fr'))).toBeNull();
});

test('theme toggle switches to Noir and persists', async ({ page }) => {
  await openApp(page);
  const toggle = page.locator('#theme-toggle');

  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(page.locator('html')).toHaveClass(/theme-dark/);
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');

  await page.reload();
  await expect(page.locator('html')).toHaveClass(/theme-dark/);
});

test('switching between map and list views', async ({ page }) => {
  await openApp(page, TWO_FILMS_IN_FRANCE);

  await page.locator('#view-btn-list').click();
  await expect(page.locator('#list-card')).toBeVisible();
  await expect(page.locator('#map-card')).toBeHidden();
  await expect(page.locator('#list-body')).toContainText('Amélie');

  await page.locator('#view-btn-map').click();
  await expect(page.locator('#map-card')).toBeVisible();
  await expect(page.locator('#list-card')).toBeHidden();
});
