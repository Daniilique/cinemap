import { test, expect, tc } from './support/fixtures';
import { PICKS, Picks, POSTER_URL } from './helpers';

test.describe('List view', () => {
  test('TC-13 Switch between Map and List views', tc('TC-13'), async ({ app, page }) => {
    await app.open(PICKS);
    const mapView = await app.viewBox();

    await test.step('Press "List": all 176 countries, alphabetically, with the count', async () => {
      await app.showList();
      await expect(app.map).toBeHidden();
      await expect(app.listBody.locator('.list-row')).toHaveCount(176);
      const names = await app.listBody.locator('.list-country').allTextContents();
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
      await expect(app.listCount).toHaveText('2 of 176 countries picked');
      await expect(page.getByRole('button', { name: 'List', exact: true })).toHaveClass(/\bactive\b/);
    });

    await test.step('Press "Map": the map comes back unchanged', async () => {
      await app.showMap();
      await expect(app.listBody).toBeHidden();
      expect(await app.viewBox()).toEqual(mapView);
      await expect(app.countryElement('fr')).toHaveClass(/\bhas-movie\b/);
    });
  });

  test('TC-14 Picked tile shows poster, title, year and director', tc('TC-14'), async ({ app, page }) => {
    const picks: Picks = {
      fr: { movies: [{ id: 'm1', title: 'Amélie', year: '2001', director: 'Jean-Pierre Jeunet', posterUrl: POSTER_URL }], favoriteId: 'm1' },
      jp: PICKS.jp,
      it: { movies: [{ id: 'm3', title: 'Il Postino', year: '', director: '', posterUrl: '' }], favoriteId: 'm3' },
    };
    await app.open(picks);
    await app.showList();

    await test.step('France: flag, name, title and "year · director" over the poster', async () => {
      const fr = app.tile('fr');
      await expect(fr.locator('.tile-poster')).toBeVisible();
      await expect(fr.locator('.list-flag')).not.toBeEmpty();
      await expect(fr.locator('.list-country')).toHaveText('France');
      await expect(fr.locator('.list-film')).toHaveText('Amélie');
      await expect(fr.locator('.list-meta')).toHaveText('2001 · Jean-Pierre Jeunet');
    });

    await test.step('Japan: the same text on a plain background (no poster)', async () => {
      const jp = app.tile('jp');
      await expect(jp.locator('.tile-poster')).toHaveCount(0);
      await expect(jp.locator('.list-film')).toHaveText('Spirited Away');
      await expect(jp.locator('.list-meta')).toHaveText('2001 · Hayao Miyazaki');
    });

    await test.step('Italy: no year or director, so no extra line', async () => {
      await expect(app.tile('it').locator('.list-film')).toHaveText('Il Postino');
      await expect(app.tile('it').locator('.list-meta')).toHaveCount(0);
    });

    await test.step('Hovering France enlarges the poster slightly; the tile does not flip', async () => {
      const fr = app.tile('fr');
      await fr.hover();
      await expect.poll(() => fr.locator('.tile-poster').evaluate((el) => getComputedStyle(el).transform))
        .toBe('matrix(1.04, 0, 0, 1.04, 0, 0)');
      expect(await fr.evaluate((el) => getComputedStyle(el).transform)).toBe('none');
      await expect(fr.locator('.list-film')).toBeVisible();
      await expect(page.locator('.flip-inner')).toHaveCount(0);
    });
  });

  test('TC-15 List tile opens the country dialog', tc('TC-15'), async ({ app }) => {
    await app.open(PICKS);
    await app.showList();

    await test.step('Click the Japan tile', async () => {
      await app.tile('jp').click();
    });

    await test.step('The Japan dialog opens showing Spirited Away', async () => {
      await app.expectDialogFor('Japan');
      await expect(app.dialog.locator('.movie-title')).toHaveText('Spirited Away');
    });
  });
});
