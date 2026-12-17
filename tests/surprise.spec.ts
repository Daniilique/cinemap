import { test, expect, tc } from './support/fixtures';

test.describe('Surprise me', () => {
  test('TC-30 Surprise me picks a film from that country', tc('TC-30'), async ({ app, page }) => {
    await app.open();
    await app.waitForFilmDatabase();
    const picked: string[] = [];

    // The app's own database query: is this title tagged Oman (exact country match, not Romania)?
    const expectTaggedOman = async (title: string) => {
      const tags = (await page.evaluate(`searchLocalMovieDb(${JSON.stringify(title)}, 'Oman', 20)
        .then(rows => rows.filter(r => r.title === ${JSON.stringify(title)}).map(r => r.countryField))`)) as string[];
      const isOman = await page.evaluate(`${JSON.stringify(tags)}.some(f => countryFieldMatches(f, 'Oman'))`);
      expect(isOman, `"${title}" is tagged Oman in the database (tags: ${tags.join(' | ')})`).toBe(true);
    };

    await test.step('Open Oman and press "Surprise me"', async () => {
      await app.openCountry('Oman');
      await app.dialog.getByRole('button', { name: 'Surprise me' }).click();
    });

    await test.step('The title fills with a film tagged Oman; the button says "Surprise again"', async () => {
      await expect(app.surpriseButton).toHaveText('Surprise again');
      const title = await app.titleInput.inputValue();
      expect(title).not.toBe('');
      await expectTaggedOman(title);
      picked.push(title);
    });

    await test.step('Press "Surprise again" three times: Oman every time, never the same title twice in a row', async () => {
      for (let i = 0; i < 3; i++) {
        await app.surpriseButton.click();
        await expect(app.surpriseButton).toHaveText('Surprise again');
        const title = await app.titleInput.inputValue();
        await expectTaggedOman(title);
        expect(title).not.toBe(picked[picked.length - 1]);
        picked.push(title);
      }
      test.info().annotations.push({ type: 'Picked', description: picked.join(' → ') });
    });
  });

  test('TC-31 Surprise me without the database or network', tc('TC-31'), async ({ app, page }) => {
    await test.step('Block the film database and Wikipedia', async () => {
      await page.route('**/movies.jsonl.gz', (r) => r.abort());
      await app.open();
      await page.route(/wikipedia\.org/, (r) => r.abort());
    });

    await test.step('Open Oman, press "Add film", then "Surprise me"', async () => {
      await app.openCountry('Oman');
      await app.startAddingFilm();
      await app.surpriseButton.click();
    });

    await test.step('The status explains it, and the form stays usable', async () => {
      await expect(page.locator('#surprise-status')).toHaveText('Live suggestions need a regular browser tab — type a title by hand instead.');
      await expect(app.surpriseButton).toBeEnabled();
      await app.titleInput.fill('Typed By Hand');
      await app.closeSuggestions();
      await app.saveButton.click();
      await expect(app.dialog.locator('.movie-title')).toHaveText('Typed By Hand');
    });
  });
});
