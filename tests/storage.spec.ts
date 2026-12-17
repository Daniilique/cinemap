import { test, expect, tc } from './support/fixtures';

const STORAGE_FULL_MSG =
  'Couldn’t save: this browser’s storage is full. Export your picks as a backup, then remove some films or posters.';

test.describe('Saving picks in the browser', () => {
  test('TC-35 Storage full: error shown and nothing half-saved', tc('TC-35'), async ({ app, page }) => {
    await test.step('Make every film write fail with a quota error', async () => {
      await page.addInitScript(() => {
        const setItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key: string, value: string) {
          if (key.startsWith('movie:')) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
          return setItem.call(this, key, value);
        };
      });
      await app.open();
    });

    await test.step('Open Italy, add a film and save', async () => {
      await app.openCountry('Italy');
      await app.startAddingFilm();
      await app.titleInput.fill('Too Big To Save');
      await app.closeSuggestions();
      await app.saveButton.click();
    });

    await test.step('The form shows the storage-full message; Italy is not filled', async () => {
      await expect(app.warning).toHaveText(STORAGE_FULL_MSG);
      await expect(app.titleInput).toHaveValue('Too Big To Save'); // still in the form, nothing lost
      await expect(app.countryElement('it')).not.toHaveClass(/\bhas-movie\b/);
      await expect(app.progressCount).toHaveText('0');
    });

    await test.step('After a reload there is no film', async () => {
      await app.reload();
      await expect(app.countryElement('it')).not.toHaveClass(/\bhas-movie\b/);
      expect(await app.storedPick('it')).toBeNull();
    });
  });

  test('TC-36 Posters are stored as small embedded images', tc('TC-36'), async ({ app, page }) => {
    await app.open();
    await app.waitForFilmDatabase();

    await test.step('Add "La Haine" to France from a suggestion with a poster', async () => {
      await app.openCountry('France');
      await app.startAddingFilm();
      await app.typeTitle('La Haine');
      await app.suggestions.first().click();
      await expect(app.capturedLine).toContainText('poster attached');
      await app.saveButton.click();
      await expect(app.dialog.locator('.movie-title')).toHaveText('La Haine');
    });

    await test.step('The saved poster is an embedded JPEG at most 185 px wide', async () => {
      const poster: string = (await app.storedPick('fr')).movies[0].posterUrl;
      expect(poster.startsWith('data:image/jpeg')).toBe(true);
      const width = await page.evaluate(async (src) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        return img.naturalWidth;
      }, poster);
      expect(width).toBeGreaterThan(0);
      expect(width).toBeLessThanOrEqual(185);
    });

    await test.step('The poster still shows with image downloads blocked', async () => {
      await page.unroute('https://image.tmdb.org/**');
      await page.route('https://image.tmdb.org/**', (r) => r.abort());
      await app.reload();
      await app.openCountry('France');
      const img = app.dialog.getByRole('img', { name: 'Poster: La Haine' });
      await expect(img).toBeVisible();
      await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);
    });
  });
});
