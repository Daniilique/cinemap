import { expect, Page } from '@playwright/test';

export type Picks = Record<string, { movies: object[]; favoriteId: string | null }>;

export const PICKS: Picks = {
  fr: { movies: [{ id: 'm1', title: 'Amélie', year: '2001', director: 'Jean-Pierre Jeunet', posterUrl: '' }], favoriteId: 'm1' },
  jp: { movies: [{ id: 'm2', title: 'Spirited Away', year: '2001', director: 'Hayao Miyazaki', posterUrl: '' }], favoriteId: 'm2' },
};

// 1×1 transparent PNG, used as a fake poster
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

// Cross-origin fetch() needs this even for mocked responses
const CORS = { 'Access-Control-Allow-Origin': '*' };

export const WIKI_DIRECTOR = 'Mathieu Kassovitz';
export const WIKI_EXTRACT =
  `La Haine is a 1995 French drama film directed by ${WIKI_DIRECTOR}.`;

// Block everything external, then mock the services the app uses.
// Routes registered later take priority, so the catch-all goes first.
export async function mockNetwork(page: Page) {
  await page.route(/^https?:\/\/(?!localhost)/, (route) => route.abort());

  await page.route('https://image.tmdb.org/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1PX, headers: CORS })
  );

  await page.route(/wikipedia\.org\/w\/api\.php/, (route) =>
    route.fulfill({ json: { query: { search: [{ title: 'La Haine' }] } }, headers: CORS })
  );

  await page.route(/wikipedia\.org\/api\/rest_v1\/page\/summary\//, (route) =>
    route.fulfill({
      headers: CORS,
      json: {
        title: 'La Haine',
        description: '1995 film by Mathieu Kassovitz',
        extract: WIKI_EXTRACT,
        thumbnail: { source: 'https://image.tmdb.org/t/p/w342/fake.jpg' },
      },
    })
  );
}

// Open the app (offline, mocked) with the welcome popup skipped and optional picks pre-loaded
export async function openApp(page: Page, picks: Picks = {}) {
  await mockNetwork(page);
  await page.addInitScript((seed) => {
    localStorage.setItem('onboarding-seen', '1');
    for (const [code, data] of Object.entries(seed)) {
      localStorage.setItem('movie:' + code, JSON.stringify(data));
    }
  }, picks);
  await page.goto('/');
  await expect(page.locator('#map-svg')).toBeVisible();
}

// Accept every confirm/alert and record their messages
export function acceptDialogs(page: Page) {
  const messages: string[] = [];
  page.on('dialog', async (d) => {
    messages.push(d.message());
    await d.accept();
  });
  return messages;
}

// Multi-part countries (fr, us, no, ru…) need the mainland path
export function country(page: Page, code: string) {
  return page.locator(`#map-svg #${code} path.mainland, #map-svg path#${code}`).first();
}

// The local movie DB loads in a Web Worker once the page is idle; wait for it when a test needs it
export async function waitForMovieDb(page: Page) {
  // movieDbSize is a top-level `let`, not a window property, so evaluate it by name.
  // startMovieDatabase() is idempotent: calling it skips the idle wait.
  await page.evaluate('startMovieDatabase()');
  await page.waitForFunction('movieDbSize > 0', null, { timeout: 30_000 });
}
