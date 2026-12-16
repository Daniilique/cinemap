import { test, expect, Page } from '@playwright/test';
import fs from 'fs';

const PICKS = {
  fr: { movies: [{ id: 'm1', title: 'Amélie', year: '2001', director: 'Jean-Pierre Jeunet', posterUrl: '' }], favoriteId: 'm1' },
  jp: { movies: [{ id: 'm2', title: 'Spirited Away', year: '2001', director: 'Hayao Miyazaki', posterUrl: '' }], favoriteId: 'm2' },
};

// Open the app with the welcome popup skipped and optional picks pre-loaded
async function openApp(page: Page, picks: Record<string, unknown> = {}) {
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
function acceptDialogs(page: Page) {
  const messages: string[] = [];
  page.on('dialog', async (d) => {
    messages.push(d.message());
    await d.accept();
  });
  return messages;
}

test('export downloads all picks as JSON', async ({ page }) => {
  await openApp(page, PICKS);

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const download = await downloadPromise;

  expect(download.suggestedFilename()).toBe('cinemap-picks.json');
  const json = JSON.parse(fs.readFileSync(await download.path(), 'utf-8'));
  expect(json.app).toBe('CINEMAP');
  expect(json.count).toBe(2);
  expect(json.picks.fr.movies[0].title).toBe('Amélie');
  expect(json.picks.jp.movies[0].title).toBe('Spirited Away');
});

test('export with no picks shows a warning', async ({ page }) => {
  await openApp(page);
  const messages = acceptDialogs(page);

  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await expect.poll(() => messages).toContainEqual(expect.stringContaining('No picks to export'));
});

test('import restores picks from a backup file', async ({ page }, testInfo) => {
  const file = testInfo.outputPath('backup.json');
  fs.writeFileSync(file, JSON.stringify({ app: 'CINEMAP', count: 2, picks: PICKS }));

  await openApp(page); // empty app
  const messages = acceptDialogs(page);

  await page.locator('#import-file-input').setInputFiles(file);

  await expect.poll(() => messages).toContainEqual(expect.stringContaining('Imported 2 films across 2 countries'));
  expect(messages[0]).toContain('Import 2 films across 2 countries?');

  // Data really landed in storage and survives a reload
  await page.reload();
  await page.locator('#view-btn-list').click();
  await expect(page.locator('#list-body')).toContainText('Amélie');
  await expect(page.locator('#list-body')).toContainText('Spirited Away');
});

test('import of an invalid file shows an error', async ({ page }, testInfo) => {
  const file = testInfo.outputPath('broken.json');
  fs.writeFileSync(file, '{ this is not json');

  await openApp(page);
  const messages = acceptDialogs(page);

  await page.locator('#import-file-input').setInputFiles(file);
  await expect.poll(() => messages).toContainEqual(expect.stringContaining('Could not read that file'));
});