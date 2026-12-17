import { readFileSync } from 'fs';
import { Page } from '@playwright/test';
import { test, expect, tc } from './support/fixtures';
import { CinemapApp } from './support/cinemap';
import { acceptDialogs, PICKS, POSTER_URL } from './helpers';

// Chooses a file in the app's (hidden) Import file picker.
async function importFile(page: Page, contents: unknown, name = 'cinemap-picks.json') {
  const buffer = Buffer.from(typeof contents === 'string' ? contents : JSON.stringify(contents));
  await page.locator('#import-file-input').setInputFiles({ name, mimeType: 'application/json', buffer });
}

async function resetEverything(app: CinemapApp) {
  await app.resetButton.click();
  await app.resetDialog.getByRole('button', { name: 'Reset map' }).click();
  await expect(app.progressCount).toHaveText('0');
}

test.describe('Export, import and reset', () => {
  test('TC-37 Export picks as JSON', tc('TC-37'), async ({ app, page }) => {
    await app.open(PICKS);

    await test.step('Press "Export": cinemap-picks.json downloads', async () => {
      const download = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Export', exact: true }).click();
      const file = await download;
      expect(file.suggestedFilename()).toBe('cinemap-picks.json');

      const json = JSON.parse(readFileSync((await file.path())!, 'utf8'));
      expect(json.app).toBe('CINEMAP');
      expect(new Date(json.exportedAt).toString()).not.toBe('Invalid Date');
      expect(json.count).toBe(2);
      expect(json.picks.fr.movies[0].title).toBe('Amélie');
      expect(json.picks.jp.movies[0].title).toBe('Spirited Away');
    });

    await test.step('With no picks, Export shows an alert instead', async () => {
      await resetEverything(app);
      const dialogs = acceptDialogs(page);
      await page.getByRole('button', { name: 'Export', exact: true }).click();
      await expect.poll(() => dialogs).toEqual(['No picks to export yet — add a few films first.']);
    });
  });

  test('TC-38 Import a valid export file', tc('TC-38'), async ({ app, page }) => {
    await app.open();
    const dialogs = acceptDialogs(page);

    await test.step('Import a file with 3 films across 2 countries and accept', async () => {
      await importFile(page, {
        app: 'CINEMAP',
        count: 2,
        picks: {
          it: { movies: [{ id: 'i1', title: 'Il Postino', year: '1994' }, { id: 'i2', title: 'La Strada', year: '1954' }], favoriteId: 'i2' },
          de: { movies: [{ id: 'd1', title: 'Run Lola Run', year: '1998' }], favoriteId: 'd1' },
        },
      });
    });

    await test.step('Confirmation, then a success alert; the map updates', async () => {
      await expect.poll(() => dialogs).toEqual([
        'Import 3 films across 2 countries? This will overwrite any existing picks for those countries.',
        'Imported 3 films across 2 countries.',
      ]);
      await expect(app.progressCount).toHaveText('2');
      await expect(app.countryElement('it')).toHaveAttribute('aria-label', 'Italy: La Strada');
      await expect(app.countryElement('de')).toHaveAttribute('aria-label', 'Germany: Run Lola Run');
    });
  });

  test('TC-39 Cancel an import', tc('TC-39'), async ({ app, page }) => {
    await app.open(PICKS);
    const before = await app.storedPick('fr');

    await test.step('Import a file that changes France, and press Cancel', async () => {
      const confirm = page.waitForEvent('dialog');
      await importFile(page, { picks: { fr: { movies: [{ id: 'x1', title: 'La Haine' }], favoriteId: 'x1' } } });
      const dialog = await confirm;
      expect(dialog.type()).toBe('confirm');
      await dialog.dismiss();
    });

    await test.step('Nothing changes', async () => {
      await expect(app.countryElement('fr')).toHaveAttribute('aria-label', 'France: Amélie');
      expect(await app.storedPick('fr')).toEqual(before);
      await expect(app.progressCount).toHaveText('2');
    });
  });

  test('TC-40 Import rejects bad and unsafe files', tc('TC-40'), async ({ app, page }) => {
    await app.open();
    const dialogs = acceptDialogs(page);

    await test.step('A file that is not JSON', async () => {
      await importFile(page, 'this is not json', 'notes.json');
      await expect.poll(() => dialogs).toEqual(['Could not read that file — make sure it’s a JSON file exported from Cinemap.']);
    });

    await test.step('JSON with only unknown country codes', async () => {
      dialogs.length = 0;
      await importFile(page, { picks: { xx: { movies: [{ id: 'a', title: 'A' }] }, zz: { title: 'B' } } });
      await expect.poll(() => dialogs).toEqual(['No valid picks found in that file.']);
    });

    const evilId = `x'"><img src=x onerror="window.__pwned=1">`;
    const evilTitle = '<img src=x onerror="window.__pwned=1">Evil';

    await test.step('JSON with an unsafe film id, title and poster URL', async () => {
      dialogs.length = 0;
      await importFile(page, {
        picks: {
          fr: {
            movies: [{ id: evilId, title: evilTitle, posterUrl: `${POSTER_URL}"); background: url("x' onerror=alert(1)` }],
            favoriteId: evilId,
          },
        },
      });
      await expect.poll(() => dialogs).toHaveLength(2);
    });

    await test.step('The unsafe id is replaced, no script runs, and the list still renders', async () => {
      const saved = await app.storedPick('fr');
      expect(saved.movies[0].id).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
      expect(saved.favoriteId).toBe(saved.movies[0].id);
      await app.showList();
      await expect(app.listBody.locator('.list-row')).toHaveCount(176);
      await expect(app.tile('fr').locator('.list-film')).toHaveText(evilTitle); // shown as text, not markup
      await app.tile('fr').click();
      await app.expectDialogFor('France');
      await app.dialog.locator('.star-btn').click(); // its inline handler uses the (now safe) id
      await expect(app.dialog.locator('.star-btn')).toHaveAttribute('aria-pressed', 'true');
      expect(await page.evaluate(() => (window as any).__pwned)).toBeUndefined();
      expect(dialogs).toHaveLength(2); // no alert(1)
    });
  });

  test('TC-41 Import an old single-film export', tc('TC-41'), async ({ app, page }) => {
    await app.open();
    const dialogs = acceptDialogs(page);

    await test.step('Import an export from before multi-film support, and accept', async () => {
      await importFile(page, {
        app: 'CINEMAP',
        picks: {
          fr: { title: 'Amélie', year: '2001', director: 'Jean-Pierre Jeunet', posterUrl: '' },
          jp: { title: 'Spirited Away', year: '2001' },
        },
      });
      await expect.poll(() => dialogs).toHaveLength(2);
      expect(dialogs[1]).toBe('Imported 2 films across 2 countries.');
    });

    await test.step('Each country has that film as its only, favourite film', async () => {
      for (const [code, title] of [['fr', 'Amélie'], ['jp', 'Spirited Away']]) {
        const saved = await app.storedPick(code);
        expect(saved.movies).toHaveLength(1);
        expect(saved.movies[0].title).toBe(title);
        expect(saved.favoriteId).toBe(saved.movies[0].id);
      }
      await expect(app.countryElement('fr')).toHaveAttribute('aria-label', 'France: Amélie');
    });
  });

  test('TC-42 Reset all picks with confirmation', tc('TC-42'), async ({ app, page }) => {
    await app.open(PICKS);
    await app.zoomButton('Zoom in').click();
    await app.mapSettled();

    await test.step('Press "Reset": the dialog counts what goes, and focuses Cancel', async () => {
      await app.resetButton.click();
      await expect(app.resetOverlay).toHaveClass(/\bopen\b/);
      await expect(app.resetDialog).toBeVisible();
      await expect(app.resetDialog).toContainText('This removes 2 films across 2 countries');
      await expect(app.resetDialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    });

    await test.step('Cancel keeps everything', async () => {
      await app.resetDialog.getByRole('button', { name: 'Cancel' }).click();
      await expect(app.resetOverlay).not.toHaveClass(/\bopen\b/);
      await expect(app.progressCount).toHaveText('2');
    });

    await test.step('Reset again and press "Reset map"', async () => {
      await app.resetButton.click();
      await app.resetDialog.getByRole('button', { name: 'Reset map' }).click();
    });

    await test.step('Map and list are empty, zoom is reset, Reset is disabled', async () => {
      await expect(app.resetOverlay).not.toHaveClass(/\bopen\b/);
      await expect(app.progressCount).toHaveText('0');
      await expect(page.locator('#map-svg .has-movie')).toHaveCount(0);
      await app.mapSettled();
      expect(await app.scale()).toBeCloseTo(1, 2);
      await expect(app.resetButton).toBeDisabled();
      await app.showList();
      await expect(app.listCount).toHaveText('0 of 176 countries picked');
    });

    await test.step('Nothing comes back after a reload', async () => {
      await app.reload();
      await expect(app.progressCount).toHaveText('0');
      expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('movie:')))).toEqual([]);
    });
  });

  test('TC-43 Reset is disabled with no picks', tc('TC-43'), async ({ app }) => {
    await app.open();

    await test.step('"Reset" in the footer is disabled', async () => {
      await expect(app.resetButton).toBeVisible();
      await expect(app.resetButton).toBeDisabled();
    });
  });

  test('TC-44 Export poster wall image', tc('TC-44'), async ({ app, page }) => {
    // France's poster is saved as a web link (as happens when it couldn't be embedded at save time).
    await app.open({ ...PICKS, fr: { ...PICKS.fr, movies: [{ ...PICKS.fr.movies[0], posterUrl: POSTER_URL }] } });

    await test.step('Press "Export poster wall": cinemap-poster-wall.png downloads', async () => {
      const posterFetched = page.waitForRequest(POSTER_URL);
      const download = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Export poster wall' }).click();
      const file = await download;
      expect(file.suggestedFilename()).toBe('cinemap-poster-wall.png');
      const png = readFileSync((await file.path())!);
      expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a'); // PNG signature
      const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
      test.info().annotations.push({ type: 'Poster wall', description: `${width}×${height} px, ${png.length} bytes` });
      // Two picks: a 640-point-wide sheet, drawn at 2x so it stays sharp.
      expect(width).toBe(1280);
      expect(height).toBeGreaterThan(0);
      await test.step('The poster saved as a link is fetched and drawn', async () => {
        await posterFetched;
      });
    });

    await test.step('With no picks, it shows an alert instead', async () => {
      await resetEverything(app);
      const dialogs = acceptDialogs(page);
      await page.getByRole('button', { name: 'Export poster wall' }).click();
      await expect.poll(() => dialogs).toEqual(['Pick at least one film before exporting a poster wall.']);
    });
  });
});
