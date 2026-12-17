import { readFileSync } from 'fs';
import path from 'path';
import { test, expect, tc } from './support/fixtures';
import { PICKS, Picks, POSTER_URL } from './helpers';

const EMBEDDED_POSTER = 'data:image/png;base64,' + readFileSync(path.join(__dirname, '..', 'favicon.png')).toString('base64');

test.describe('Add a film', () => {
  test('TC-16 Add a film by typing a title', tc('TC-16'), async ({ app }) => {
    await app.open();

    await test.step('Open Italy and press "Add film"', async () => {
      await app.openCountry('Italy');
      await app.startAddingFilm();
    });

    await test.step('Type "My Test Film" and press "Add film" in the form', async () => {
      await app.titleInput.fill('My Test Film');
      await app.closeSuggestions();
      await app.saveButton.click();
    });

    await test.step("The dialog returns to Italy's view showing the film", async () => {
      await expect(app.dialog.locator('.movie-title')).toHaveText('My Test Film');
      await expect(app.countryElement('it')).toHaveClass(/\bhas-movie\b/);
      await expect(app.progressCount).toHaveText('1');
    });

    await test.step('After a reload the film is still there', async () => {
      await app.reload();
      await expect(app.progressCount).toHaveText('1');
      await app.openCountry('Italy');
      await expect(app.dialog.locator('.movie-title')).toHaveText('My Test Film');
    });
  });

  test.describe('with the local film database', () => {
    test.beforeEach(async ({ app }) => {
      await app.open();
      await app.waitForFilmDatabase();
    });

    test('TC-17 Suggestions come from the local film database with country check', tc('TC-17'), async ({ app, page }) => {
      const filmServiceRequests: string[] = [];
      page.on('request', (r) => { if (/omdbapi\.com|themoviedb\.org\/3|[a-z]+\.wikipedia\.org\/w\/api\.php.*srsearch=La(%20|\+)Haine&/.test(r.url())) filmServiceRequests.push(r.url()); });

      await test.step('Open France, press "Add film", type "La Haine"', async () => {
        await app.openCountry('France');
        await app.startAddingFilm();
        await app.typeTitle('La Haine');
      });

      await test.step('"La Haine", 1995, with France marked as a match', async () => {
        const first = app.suggestions.first();
        await expect(first.locator('.suggest-title')).toHaveText('La Haine');
        await expect(first.locator('.suggest-meta')).toContainText('1995');
        await expect(first.locator('.suggest-country-match')).toHaveText('France');
      });

      await test.step('No film service was searched (Wikipedia only adds the director)', async () => {
        expect(filmServiceRequests).toEqual([]);
      });
    });

    test('TC-18 Suggestion from another country is flagged', tc('TC-18'), async ({ app }) => {
      await test.step('Open United States, press "Add film", type "La Haine"', async () => {
        await app.openCountry('United States');
        await app.startAddingFilm();
        await app.typeTitle('La Haine');
      });

      await test.step('The suggestion says "France (not United States)"', async () => {
        const laHaine = app.suggestions.filter({ has: app.page.locator('.suggest-title', { hasText: /^La Haine$/ }) }).first();
        await expect(laHaine.locator('.suggest-country-mismatch')).toHaveText('France (not United States)');
      });
    });

    test('TC-19 Choose a suggestion with the keyboard', tc('TC-19'), async ({ app }) => {
      await test.step('Open France, type "La Haine", press Arrow Down, then Enter', async () => {
        await app.openCountry('France');
        await app.startAddingFilm();
        await app.typeTitle('La Haine');
        await app.titleInput.press('ArrowDown');
        await app.titleInput.press('Enter');
      });

      await test.step('The title, details line and poster preview are filled in', async () => {
        await expect(app.titleInput).toHaveValue('La Haine');
        await expect(app.capturedLine).toContainText('✓');
        await expect(app.capturedLine).toContainText('1995');
        await expect(app.capturedLine).toContainText('poster attached');
        await expect(app.page.locator('#poster-preview')).toBeVisible();
        await app.expectDialogFor('France'); // Enter picked the suggestion, it didn't save the form
      });
    });

    test('TC-20 Accented Latin title searches the local database', tc('TC-20'), async ({ app, page }) => {
      const spanishWiki: string[] = [];
      page.on('request', (r) => { if (r.url().includes('es.wikipedia.org')) spanishWiki.push(r.url()); });

      await test.step('Open France, type "Amélie"', async () => {
        await app.openCountry('France');
        await app.startAddingFilm();
        await app.typeTitle('Amélie');
      });

      await test.step('Suggestions come from the local database, with a country badge', async () => {
        await expect(app.suggestions.first().locator('.suggest-title')).toContainText('Amélie');
        await expect(app.suggestions.first().locator('.suggest-country-match')).toHaveText(/France/);
        expect(spanishWiki, 'Spanish Wikipedia was not searched').toEqual([]);
      });
    });

    test('TC-26 Changing the title after choosing a suggestion drops its details', tc('TC-26'), async ({ app }) => {
      await test.step('Open France, add film, choose the "La Haine" suggestion', async () => {
        await app.openCountry('France');
        await app.startAddingFilm();
        await app.typeTitle('La Haine');
        await app.suggestions.first().click();
        await expect(app.capturedLine).toContainText('poster attached');
      });

      await test.step('Edit the title to "La Haine 2"', async () => {
        await app.titleInput.fill('La Haine 2');
      });

      await test.step('Year, director and poster from the suggestion are cleared', async () => {
        await expect(app.capturedLine).toBeHidden();
        await expect(app.page.locator('#poster-preview')).toBeHidden();
        await app.closeSuggestions();
        await app.saveButton.click();
        await expect(app.dialog.locator('.movie-title')).toHaveText('La Haine 2');
        const saved = await app.storedPick('fr');
        expect(saved.movies[0]).toMatchObject({ title: 'La Haine 2', year: '', director: '', posterUrl: '' });
      });
    });
  });

  test('TC-21 Non-Latin title searches the matching Wikipedia edition', tc('TC-21'), async ({ app, page }) => {
    await app.open();

    await test.step('Open Russia, press "Add film"', async () => {
      await app.openCountry('Russia');
      await app.startAddingFilm();
    });

    await test.step('Type "Сталкер": status reads "Searching Russian Wikipedia…"', async () => {
      // The status only shows until the (mocked, instant) search answers, so record every text
      // the suggestion list shows instead of hoping to look at the right moment.
      await page.evaluate(() => {
        const list = document.getElementById('suggest-dropdown')!;
        const seen: string[] = ((window as any).__suggestTexts = []);
        new MutationObserver(() => seen.push(list.textContent || '')).observe(list, { childList: true, subtree: true, characterData: true });
      });
      const russianSearch = page.waitForRequest((r) => r.url().startsWith('https://ru.wikipedia.org/w/api.php'));
      await app.titleInput.fill('Сталкер');
      await expect.poll(() => page.evaluate(() => (window as any).__suggestTexts as string[])).toContain('Searching Russian Wikipedia…');
      await test.step('The search goes to ru.wikipedia.org', async () => {
        await russianSearch;
      });
    });
  });

  test('TC-22 Esc closes only the suggestion list', tc('TC-22'), async ({ app }) => {
    await app.open();
    await app.openCountry('Italy');
    await app.startAddingFilm();

    await test.step('Type "La": suggestions open', async () => {
      await app.titleInput.fill('La');
      await expect(app.titleInput).toHaveAttribute('aria-expanded', 'true');
      await expect(app.suggestionList).toBeVisible();
    });

    await test.step('First Esc closes the list and keeps the dialog open', async () => {
      await app.titleInput.press('Escape');
      await expect(app.suggestionList).toBeHidden();
      await app.expectDialogFor('Italy');
    });

    await test.step('Second Esc closes the dialog', async () => {
      await app.titleInput.press('Escape');
      await app.expectDialogClosed();
    });
  });

  test('TC-23 Add details manually', tc('TC-23'), async ({ app, page }) => {
    await app.open();

    await test.step('Open Chad, press "Add film", type "Obscure Film"', async () => {
      await app.openCountry('Chad');
      await app.startAddingFilm();
      await app.titleInput.fill('Obscure Film');
      await app.closeSuggestions();
    });

    await test.step('Open the manual fields and fill in year, director and poster URL', async () => {
      await app.dialog.getByRole('button', { name: /Add details manually/ }).click();
      await expect(page.getByRole('textbox', { name: 'Year' })).toBeFocused();
      await page.getByRole('textbox', { name: 'Year' }).fill('1999');
      await page.getByRole('textbox', { name: 'Director (optional)' }).fill('A. Person');
      await page.getByRole('textbox', { name: 'Poster image URL (optional)' }).fill(POSTER_URL);
      await expect(app.capturedLine).toContainText('1999 · A. Person · poster attached');
    });

    await test.step("Save: Chad's view shows the title, details and poster", async () => {
      await app.saveButton.click();
      await expect(app.dialog.locator('.movie-title')).toHaveText('Obscure Film');
      await expect(app.dialog.locator('.meta-line')).toHaveText('1999 · Dir. A. Person');
      const poster = app.dialog.getByRole('img', { name: 'Poster: Obscure Film' });
      await expect(poster).toBeVisible();
      await expect(poster).toHaveAttribute('src', POSTER_URL);
    });
  });

  test('TC-24 Duplicate title warnings', tc('TC-24'), async ({ app }) => {
    await app.open(PICKS);

    await test.step('France: typing "Amélie" warns it is already on the list', async () => {
      await app.openCountry('France');
      await app.startAddingFilm();
      await app.titleInput.fill('Amélie');
      await expect(app.warning).toHaveText('“Amélie” is already on this country’s list. Pick a different title.');
    });

    await test.step('France: pressing "Add film" does not save it', async () => {
      await app.closeSuggestions();
      await app.saveButton.click();
      await expect(app.warning).toHaveText('“Amélie” is already on France’s list. Pick a different title.');
      expect((await app.storedPick('fr')).movies).toHaveLength(1);
      await app.closeDialog();
    });

    await test.step('Germany: "Amélie" shows "Already used for France." but still saves', async () => {
      await app.openCountry('Germany');
      await app.startAddingFilm();
      await app.titleInput.fill('Amélie');
      await expect(app.warning).toHaveText('Already used for France.');
      await app.closeSuggestions();
      await app.saveButton.click();
      await expect(app.dialog.locator('.movie-title')).toHaveText('Amélie');
      await expect(app.countryElement('de')).toHaveClass(/\bhas-movie\b/);
    });
  });

  test('TC-25 Editing the title keeps the saved year, director and poster', tc('TC-25'), async ({ app }) => {
    const picks: Picks = { ...PICKS, fr: { movies: [{ ...PICKS.fr.movies[0], posterUrl: EMBEDDED_POSTER }], favoriteId: 'm1' } };
    await app.open(picks);

    await test.step('Open France and press the Amélie row to edit it', async () => {
      await app.openCountry('France');
      await app.filmRow('Amélie').locator('.movie-row-edit').click();
      await expect(app.titleInput).toHaveValue('Amélie');
    });

    await test.step('Change the title to "Amelie" and press "Save changes"', async () => {
      await app.titleInput.fill('Amelie');
      await app.closeSuggestions();
      await app.dialog.getByRole('button', { name: 'Save changes' }).click();
    });

    await test.step('Title changed; year, director and poster unchanged', async () => {
      await expect(app.dialog.locator('.movie-title')).toHaveText('Amelie');
      await expect(app.dialog.locator('.meta-line')).toHaveText('2001 · Dir. Jean-Pierre Jeunet');
      const saved = await app.storedPick('fr');
      expect(saved.movies).toHaveLength(1);
      expect(saved.movies[0]).toMatchObject({ id: 'm1', title: 'Amelie', year: '2001', director: 'Jean-Pierre Jeunet', posterUrl: EMBEDDED_POSTER });
    });
  });

  test('TC-27 Close button in the form does not save', tc('TC-27'), async ({ app }) => {
    await app.open();

    await test.step('Open Italy, press "Add film", type "Should Not Save"', async () => {
      await app.openCountry('Italy');
      await app.startAddingFilm();
      await app.titleInput.fill('Should Not Save');
    });

    await test.step('Press the close (×) button', async () => {
      await app.closeDialog();
    });

    await test.step('Italy has no film, before and after a reload', async () => {
      await expect(app.countryElement('it')).not.toHaveClass(/\bhas-movie\b/);
      expect(await app.storedPick('it')).toBeNull();
      await app.reload();
      await expect(app.countryElement('it')).not.toHaveClass(/\bhas-movie\b/);
      expect(await app.storedPick('it')).toBeNull();
    });
  });

  test('TC-28 Back returns to the country without saving', tc('TC-28'), async ({ app }) => {
    await app.open(PICKS);

    await test.step('Open France, press "+ Add another film", type "Unsaved"', async () => {
      await app.openCountry('France');
      await app.startAddingFilm();
      await app.titleInput.fill('Unsaved');
      await app.closeSuggestions();
    });

    await test.step('Press "Back": France still shows only Amélie', async () => {
      await app.dialog.getByRole('button', { name: '‹ Back' }).click();
      await expect(app.dialog.locator('.movie-row')).toHaveCount(1);
      await expect(app.dialog.locator('.movie-title')).toHaveText('Amélie');
      expect((await app.storedPick('fr')).movies).toHaveLength(1);
    });
  });

  test('TC-29 Empty title cannot be saved', tc('TC-29'), async ({ app }) => {
    await app.open();

    await test.step('Open Italy, press "Add film"', async () => {
      await app.openCountry('Italy');
      await app.startAddingFilm();
    });

    await test.step('Press "Add film" in the form without typing', async () => {
      await app.saveButton.click();
    });

    await test.step('Nothing is saved and the browser asks for the title', async () => {
      expect(await app.titleInput.evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true);
      expect(await app.titleInput.evaluate((el: HTMLInputElement) => el.validationMessage)).not.toBe('');
      await expect(app.titleInput).toBeVisible();
      expect(await app.storedPick('it')).toBeNull();
    });
  });
});
