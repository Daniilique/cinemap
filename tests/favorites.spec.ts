import { test, expect, tc } from './support/fixtures';
import { PICKS, Picks } from './helpers';

test.describe('Several films and the favourite', () => {
  test('TC-32 Several films per country and choosing the favourite', tc('TC-32'), async ({ app, page }) => {
    await app.open(PICKS);

    await test.step('Open France and add a second film, "La Haine"', async () => {
      await app.addFilm('France', 'La Haine');
      await expect(app.dialog.locator('.movie-row')).toHaveCount(2);
      // The first film stays the favourite until another is starred
      await expect(app.dialog.locator('.movie-title')).toHaveText('Amélie');
    });

    await test.step('Press the star next to "La Haine"', async () => {
      await app.filmRow('La Haine').locator('.star-btn').click();
    });

    await test.step('La Haine is the favourite in the dialog, the map and the list', async () => {
      await expect(app.filmRow('La Haine').locator('.star-btn')).toHaveAttribute('aria-pressed', 'true');
      await expect(app.filmRow('Amélie').locator('.star-btn')).toHaveAttribute('aria-pressed', 'false');
      await expect(app.dialog.locator('.movie-title')).toHaveText('La Haine');
      await expect(app.countryElement('fr')).toHaveAttribute('aria-label', 'France: La Haine');
      await app.closeDialog();
      await app.showList();
      await expect(app.tile('fr').locator('.list-film')).toHaveText('La Haine');
    });

    await test.step('The choice survives a reload', async () => {
      await page.reload();
      await expect(app.countryElement('fr')).toHaveAttribute('aria-label', 'France: La Haine');
      const saved = await app.storedPick('fr');
      expect(saved.movies.find((m: { id: string }) => m.id === saved.favoriteId).title).toBe('La Haine');
    });
  });

  test('TC-33 Remove a film; removing the last one clears the country', tc('TC-33'), async ({ app }) => {
    const picks: Picks = {
      ...PICKS,
      fr: {
        movies: [PICKS.fr.movies[0], { id: 'm3', title: 'La Haine', year: '1995', director: 'Mathieu Kassovitz', posterUrl: '' }],
        favoriteId: 'm3',
      },
    };
    await app.open(picks);
    await expect(app.progressCount).toHaveText('2');

    await test.step('Open France and remove La Haine (the favourite)', async () => {
      await app.openCountry('France');
      await app.dialog.getByRole('button', { name: 'Remove La Haine (1995)' }).click();
    });

    await test.step('Amélie becomes the favourite', async () => {
      await expect(app.dialog.locator('.movie-row')).toHaveCount(1);
      await expect(app.filmRow('Amélie').locator('.star-btn')).toHaveAttribute('aria-pressed', 'true');
      await expect(app.dialog.locator('.movie-title')).toHaveText('Amélie');
    });

    await test.step('Remove Amélie: France is empty, grey and the count drops', async () => {
      await app.dialog.getByRole('button', { name: 'Remove Amélie (2001)' }).click();
      await expect(app.dialog).toContainText('No film added yet for France.');
      await expect(app.countryElement('fr')).not.toHaveClass(/\bhas-movie\b/);
      await expect(app.progressCount).toHaveText('1');
    });

    await test.step('Still removed after a reload', async () => {
      await app.reload();
      await expect(app.progressCount).toHaveText('1');
      expect(await app.storedPick('fr')).toBeNull();
    });
  });

  test('TC-34 Remove this pick from the edit form', tc('TC-34'), async ({ app }) => {
    await app.open(PICKS);

    await test.step('Open France, press the Amélie row, press "Remove this pick"', async () => {
      await app.openCountry('France');
      await app.filmRow('Amélie').locator('.movie-row-edit').click();
      await app.dialog.getByRole('button', { name: 'Remove this pick' }).click();
    });

    await test.step('Amélie is removed and France has no film', async () => {
      await expect(app.dialog).toContainText('No film added yet for France.');
      await expect(app.countryElement('fr')).not.toHaveClass(/\bhas-movie\b/);
      expect(await app.storedPick('fr')).toBeNull();
    });
  });
});
