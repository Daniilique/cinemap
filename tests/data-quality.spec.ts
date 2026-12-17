import { test, expect, tc } from './support/fixtures';

test.describe('Country matching', () => {
  test('TC-60 Country matching is exact, with known aliases', tc('TC-60'), async ({ app, page }) => {
    await app.open();
    await app.waitForFilmDatabase();
    const matches = (a: string, b: string) => page.evaluate(`countryStringsMatch(${JSON.stringify(a)}, ${JSON.stringify(b)})`);

    await test.step('Similar names do not match', async () => {
      for (const [a, b] of [['Niger', 'Nigeria'], ['Oman', 'Romania'], ['Guinea', 'Papua New Guinea'], ['Sudan', 'South Sudan']]) {
        expect(await matches(a, b), `${a} vs ${b}`).toBe(false);
        expect(await matches(b, a), `${b} vs ${a}`).toBe(false);
      }
    });

    await test.step('Known aliases match', async () => {
      for (const [ours, theirs] of [['United States', 'United States of America'], ['Czech Republic', 'Czechia']]) {
        expect(await matches(theirs, ours), `${theirs} vs ${ours}`).toBe(true);
      }
    });

    await test.step('Surprise me for Oman never returns a Romanian film', async () => {
      const seen = new Set<string>();
      let previous = '';
      for (let i = 0; i < 15; i++) {
        const row = (await page.evaluate(`movieDbCall('randomFilm', 'Oman', ${JSON.stringify(previous)})`)) as { title: string; countries?: string[] } | null;
        expect(row, 'the database has films from Oman').not.toBeNull();
        previous = row!.title;
        seen.add(row!.title);
        const tags = (await page.evaluate(`searchLocalMovieDb(${JSON.stringify(row!.title)}, 'Oman', 20)
          .then(rows => rows.filter(r => r.title === ${JSON.stringify(row!.title)}).map(r => r.countryField))`)) as string[];
        const omani = await page.evaluate(`${JSON.stringify(tags)}.some(f => countryFieldMatches(f, 'Oman'))`);
        expect(omani, `"${row!.title}" (${tags.join(' | ')}) is from Oman`).toBe(true);
      }
      test.info().annotations.push({ type: 'Distinct Omani films seen', description: String(seen.size) });
    });
  });
});
