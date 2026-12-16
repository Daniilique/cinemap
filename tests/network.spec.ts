import { test, expect, Page } from '@playwright/test';
import { openApp, country, WIKI_DIRECTOR } from './helpers';

const QUERY = 'La Haine'; // exact match in the local DB, France only

async function openAddForm(page: Page, code: string) {
  await country(page, code).click();
  await page.locator('#modal-overlay')
    .getByRole('button', { name: 'Add film', exact: true }).click();
}

async function searchAndGetHit(page: Page) {
  await page.locator('#f-title').fill(QUERY);
  const hit = page.locator('#suggest-dropdown .suggest-item', { hasText: QUERY }).first();
  await expect(hit).toBeVisible({ timeout: 15_000 });
  return hit;
}

test('search results are enriched with the director from Wikipedia', async ({ page }) => {
  await openApp(page);
  await openAddForm(page, 'fr');

  const hit = await searchAndGetHit(page);
  await expect(hit).toContainText(WIKI_DIRECTOR);
  await expect(hit.locator('.suggest-country-match')).toContainText('France');
});

test('film from another country is flagged as a mismatch', async ({ page }) => {
  await openApp(page);
  await openAddForm(page, 'pl');

  const hit = await searchAndGetHit(page);
  await expect(hit.locator('.suggest-country-mismatch')).toContainText('not Poland');
});

test('picking a suggestion embeds the poster and saves full details', async ({ page }) => {
  await openApp(page);
  await openAddForm(page, 'fr');

  const hit = await searchAndGetHit(page);
  await hit.click();

  await expect(page.locator('#captured-line')).toContainText('1995');
  await expect(page.locator('#captured-line')).toContainText('poster attached');
  await page.locator('button.save').click();

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('movie:fr')!));
  const film = stored.movies[0];
  expect(film.title).toBe('La Haine');
  expect(film.year).toBe('1995');
  expect(film.director).toBe(WIKI_DIRECTOR);
  expect(film.posterUrl).toMatch(/^data:image\/png;base64,/);
});

test('Surprise me fills in a verified film', async ({ page }) => {
  await openApp(page);
  await country(page, 'fr').click();
  await page.locator('#modal-overlay').getByRole('button', { name: /Surprise me/ }).click();

  await expect(page.locator('#f-title')).not.toHaveValue('', { timeout: 15_000 });
  await expect(page.locator('#captured-line')).toContainText(WIKI_DIRECTOR);
  await expect(page.locator('#surprise-btn')).toHaveText(/Surprise Again/);
});

test('search still works when Wikipedia is down', async ({ page }) => {
  await openApp(page);
  await page.route(/wikipedia\.org/, (route) => route.fulfill({ status: 503 }));
  await openAddForm(page, 'fr');

  const hit = await searchAndGetHit(page);
  await expect(hit).not.toContainText(WIKI_DIRECTOR);
  await expect(hit.locator('.suggest-country-match')).toBeVisible();
});

// Documents a known bug: accented Latin titles are routed to Spanish Wikipedia
// instead of the local database. Remove .fail once the app is fixed.
test.fail('accented title is found in the local database', async ({ page }) => {
  await openApp(page);
  await openAddForm(page, 'fr');

  await page.locator('#f-title').fill('Amélie');
  const hit = page.locator('#suggest-dropdown .suggest-item', { hasText: 'Amélie' }).first();
  await expect(hit).toBeVisible({ timeout: 5_000 });
});