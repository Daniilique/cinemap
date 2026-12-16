import { expect, Page } from '@playwright/test';

export type Picks = Record<string, { movies: object[]; favoriteId: string | null }>;

export const PICKS: Picks = {
  fr: { movies: [{ id: 'm1', title: 'Amélie', year: '2001', director: 'Jean-Pierre Jeunet', posterUrl: '' }], favoriteId: 'm1' },
  jp: { movies: [{ id: 'm2', title: 'Spirited Away', year: '2001', director: 'Hayao Miyazaki', posterUrl: '' }], favoriteId: 'm2' },
};

// Open the app with the welcome popup skipped and optional picks pre-loaded
export async function openApp(page: Page, picks: Picks = {}) {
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