import { test, expect, tc } from './support/fixtures';
import { PICKS } from './helpers';

test.describe('Find a country', () => {
  test('TC-09 Find a country: highlight, zoom and open with Enter', tc('TC-09'), async ({ app, page }) => {
    await app.open();

    await test.step('Type an ambiguous query ("Gu"): best match highlighted, map stays put', async () => {
      await app.search.pressSequentially('Gu', { delay: 60 });
      await expect(app.search).toHaveClass(/\bmatch\b/);
      await expect(page.locator('#map-svg .search-target')).toHaveCount(1);
      await page.waitForTimeout(400); // a wrong zoom would have started by now
      expect(await app.scale()).toBeCloseTo(1, 2);
    });

    await test.step('Complete it to "France": the map zooms to mainland France', async () => {
      await app.search.fill('France');
      await expect(app.countryElement('fr')).toHaveClass(/\bsearch-target\b/);
      await app.mapSettled();
      expect(await app.scale()).toBeGreaterThan(2);
      // Mainland France (not French Guiana) sits in the middle of the map
      const map = await app.map.boundingBox();
      const france = await app.countryCenter('fr');
      expect(Math.abs(france.x - (map!.x + map!.width / 2))).toBeLessThan(map!.width * 0.1);
      expect(Math.abs(france.y - (map!.y + map!.height / 2))).toBeLessThan(map!.height * 0.1);
    });

    await test.step('Press Enter: the France dialog opens', async () => {
      await app.search.press('Enter');
      await app.expectDialogFor('France');
    });
  });

  test('TC-10 Find a country: no match', tc('TC-10'), async ({ app, page }) => {
    await app.open();

    await test.step('Type "xyz" and press Enter', async () => {
      await app.search.fill('xyz');
      await app.search.press('Enter');
    });

    await test.step('No-match style, no dialog, map unchanged', async () => {
      await expect(app.search).toHaveClass(/\bno-match\b/);
      await expect(page.locator('#map-svg .search-target')).toHaveCount(0);
      await app.expectDialogClosed();
      expect(await app.scale()).toBeCloseTo(1, 2);
    });
  });

  test('TC-11 Find a country: clear button', tc('TC-11'), async ({ app, page }) => {
    await app.open();

    await test.step('Type "Spain"', async () => {
      await app.search.fill('Spain');
      await expect(app.countryElement('es')).toHaveClass(/\bsearch-target\b/);
      await expect(app.searchClear).toBeVisible();
    });

    await test.step('Press the clear (×) button', async () => {
      await app.searchClear.click();
    });

    await test.step('Search box is empty, highlight gone, focus stays in the box', async () => {
      await expect(app.search).toHaveValue('');
      await expect(page.locator('#map-svg .search-target')).toHaveCount(0);
      await expect(app.search).toBeFocused();
      await expect(app.searchClear).toBeHidden();
    });
  });

  test('TC-12 Find a country filters the list view', tc('TC-12'), async ({ app, page }) => {
    await app.open(PICKS);
    await app.showList();

    await test.step('Type "land": only countries containing "land" are shown', async () => {
      await app.search.fill('land');
      const expected = (await page.evaluate(
        `Object.values(COUNTRY_NAMES).filter(n => n.toLowerCase().includes('land')).sort((a, b) => a.localeCompare(b))`
      )) as string[];
      expect(expected.length).toBeGreaterThan(3);
      await expect(app.listBody.locator('.list-country')).toHaveText(expected);
      await expect(app.listCount).toContainText('showing matches for "land"');
    });

    await test.step('Type "zzzz": the list says no countries match', async () => {
      await app.search.fill('zzzz');
      await expect(app.listBody.locator('.list-row')).toHaveCount(0);
      await expect(app.listBody).toContainText('No countries match "zzzz"');
    });
  });
});
