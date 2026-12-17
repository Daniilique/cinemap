import { test, expect } from '@playwright/test';
import { openApp, acceptDialogs, waitForMovieDb, country, WIKI_DIRECTOR } from './helpers';

test('multi-part countries keep their borders', async ({ page }) => {
  await openApp(page);
  const stroke = await page.locator('#map-svg #fr path.mainland').evaluate(el => getComputedStyle(el).stroke);
  expect(stroke).not.toBe('none');
});

test('short exact titles are not crowded out of local search', async ({ page }) => {
  await openApp(page);
  await waitForMovieDb(page);
  const titles = await page.evaluate(`({
    it: searchLocalMovieDb('It', 'United States', 4).map(r => r.title),
    ran: searchLocalMovieDb('Ran', 'United States', 4).map(r => r.title),
  })`) as { it: string[]; ran: string[] };
  expect(titles.it).toContain('It');
  expect(titles.ran).toContain('Ran');
});

test('a gentle trackpad scroll zooms gently', async ({ page }) => {
  await openApp(page);
  const scale = await page.evaluate(`(() => {
    const svg = document.getElementById('map-svg'); const r = svg.getBoundingClientRect();
    for (let i = 0; i < 20; i++) svg.dispatchEvent(new WheelEvent('wheel',
      { deltaY: -4, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, cancelable: true }));
    return currentScale();
  })()`) as number;
  expect(scale).toBeGreaterThan(1);
  expect(scale).toBeLessThan(1.5);
});

test('editing a saved film\u2019s title keeps its year, director and poster', async ({ page }) => {
  await openApp(page, {
    fr: { movies: [{ id: 'm1', title: 'Amelie', year: '2001', director: 'Jean-Pierre Jeunet', posterUrl: 'data:image/png;base64,AAAA' }], favoriteId: 'm1' },
  });
  await country(page, 'fr').click();
  await page.locator('.movie-row', { hasText: 'Amelie' }).click();
  await page.locator('#f-title').fill('Amélie');
  await page.keyboard.press('Escape'); // close suggestions
  await page.locator('button.save').click();

  const film = await page.evaluate(() => JSON.parse(localStorage.getItem('movie:fr')!).movies[0]);
  expect(film).toMatchObject({ title: 'Amélie', year: '2001', director: 'Jean-Pierre Jeunet', posterUrl: 'data:image/png;base64,AAAA' });
});

test('typing a year by hand keeps an embedded poster', async ({ page }) => {
  await openApp(page, {
    fr: { movies: [{ id: 'm1', title: 'Amelie', year: '', director: '', posterUrl: 'data:image/png;base64,AAAA' }], favoriteId: 'm1' },
  });
  await country(page, 'fr').click();
  await page.locator('.movie-row', { hasText: 'Amelie' }).click();
  await page.locator('#manual-toggle').click();
  await page.locator('#f-year-manual').fill('2001');
  await page.locator('button.save').click();

  const film = await page.evaluate(() => JSON.parse(localStorage.getItem('movie:fr')!).movies[0]);
  expect(film).toMatchObject({ year: '2001', posterUrl: 'data:image/png;base64,AAAA' });
});

test('saving right after picking a suggestion keeps its details', async ({ page }) => {
  await openApp(page);
  // Slow poster download, so Save is clicked while the poster is still being embedded
  await page.route('https://image.tmdb.org/**', async (route) => {
    await new Promise(r => setTimeout(r, 1500));
    await route.fulfill({
      status: 200, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' },
      body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64'),
    });
  });
  await country(page, 'fr').click();
  await page.locator('#modal-overlay').getByRole('button', { name: 'Add film', exact: true }).click();
  await page.locator('#f-title').fill('La Haine');
  const hit = page.locator('#suggest-dropdown .suggest-item', { hasText: 'La Haine' }).first();
  await expect(hit).toBeVisible({ timeout: 15_000 });
  await hit.click();
  await page.locator('button.save').click(); // immediately, before the poster arrives

  await expect(page.locator('.movie-title')).toHaveText('La Haine', { timeout: 10_000 });
  const film = await page.evaluate(() => JSON.parse(localStorage.getItem('movie:fr')!).movies[0]);
  expect(film.year).toBe('1995');
  expect(film.director).toBe(WIKI_DIRECTOR);
  expect(film.posterUrl).toMatch(/^data:image\//);
});

test('an imported file cannot inject script through ids, and odd values are cleaned', async ({ page }) => {
  await openApp(page);
  acceptDialogs(page);
  const file = {
    picks: {
      fr: { movies: [{ id: "x');window.__pwned=1;('", title: 1984, year: 1984 }], favoriteId: null },
    },
  };
  await page.locator('#import-file-input').setInputFiles({
    name: 'evil.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)),
  });
  await expect(page.locator('#map-svg #fr')).toHaveClass(/has-movie/);

  await country(page, 'fr').click();
  await page.locator('.star-btn').first().click();
  await page.locator('.movie-row').first().click();
  const film = await page.evaluate(() => JSON.parse(localStorage.getItem('movie:fr')!).movies[0]);
  expect(film.id).toMatch(/^[A-Za-z0-9_-]+$/);
  expect(film.title).toBe('1984');
  expect(film.year).toBe('1984');
  expect(await page.evaluate(() => (window as any).__pwned)).toBeUndefined();
});

test('a poster URL with quotes cannot break out of the tile\u2019s CSS', async ({ page }) => {
  await openApp(page, {
    it: { movies: [{ id: 'p1', title: 'X', year: '', director: '', posterUrl: 'https://e.com/a.jpg");background:url("https://evil.example/t.png' }], favoriteId: 'p1' },
  });
  await page.locator('#view-btn-list').click();
  const bg = await page.locator('.list-row.picked .flip-front').first().evaluate(el => (el as HTMLElement).style.backgroundImage);
  expect(bg).not.toContain('url("https://evil.example');
  expect(bg).toContain('%22');
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 812 } });
  test('tapping a country does not leave the hover caption stuck', async ({ page }) => {
    await openApp(page);
    await country(page, 'fr').tap();
    await expect(page.locator('#modal-overlay')).toHaveClass(/open/);
    await expect(page.locator('#hover-name')).toHaveText('');
  });
});
