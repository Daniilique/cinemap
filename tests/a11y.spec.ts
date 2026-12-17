import AxeBuilder from '@axe-core/playwright';
import { Page } from '@playwright/test';
import { test, expect, tc } from './support/fixtures';
import { PICKS, POSTER_URL } from './helpers';

/** Presses Tab until `done` holds for the focused element; returns how many presses it took. */
async function tabUntil(page: Page, done: string, max = 40) {
  for (let i = 1; i <= max; i++) {
    await page.keyboard.press('Tab');
    if (await page.evaluate(`(el => ${done})(document.activeElement)`)) return i;
  }
  throw new Error(`Tab never reached: ${done}`);
}

const focusedId = (page: Page) => page.evaluate(() => document.activeElement?.id ?? '');

test.describe('Accessibility', () => {
  test('TC-48 Keyboard: move around the map and open a country', tc('TC-48'), async ({ app, page }) => {
    await app.open(PICKS);

    await test.step('Tab to the map: one Tab stop, focused country named in the caption', async () => {
      await tabUntil(page, `!!el.closest('#map-svg')`);
      expect(await page.locator('#map-svg [tabindex="0"]').count()).toBe(1);
      const code = await focusedId(page);
      const name = (await page.evaluate(`COUNTRY_NAMES[${JSON.stringify(code)}]`)) as string;
      await expect(page.locator('#map-svg :focus')).toHaveAttribute('role', 'button');
      expect(await page.evaluate(() => document.activeElement!.matches(':focus-visible'))).toBe(true);
      await expect(app.hoverCaption).toHaveText(name);
    });

    await test.step('The next Tab leaves the map (it is a single stop)', async () => {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => !!document.activeElement!.closest('#map-svg'))).toBe(false);
      await page.keyboard.press('Shift+Tab');
      expect(await page.evaluate(() => !!document.activeElement!.closest('#map-svg'))).toBe(true);
    });

    await test.step('Arrow keys move to the nearest country in that direction', async () => {
      for (const [key, axis, sign] of [['ArrowRight', 'x', 1], ['ArrowDown', 'y', 1], ['ArrowLeft', 'x', -1], ['ArrowUp', 'y', -1]] as const) {
        const from = await app.countryCenter(await focusedId(page));
        await page.keyboard.press(key);
        const to = await app.countryCenter(await focusedId(page));
        expect(Math.sign(to[axis] - from[axis]), `${key} moved ${axis} the right way`).toBe(sign);
        const name = (await page.evaluate(`COUNTRY_NAMES[${JSON.stringify(await focusedId(page))}]`)) as string;
        await expect(app.hoverCaption).toHaveText(name);
      }
    });

    await test.step('Enter opens the focused country', async () => {
      const name = (await page.evaluate(`COUNTRY_NAMES[${JSON.stringify(await focusedId(page))}]`)) as string;
      await page.keyboard.press('Enter');
      await app.expectDialogFor(name);
    });

    await test.step('Screen readers hear the country and its film', async () => {
      await expect(app.countryElement('fr')).toHaveAttribute('aria-label', 'France: Amélie');
      await expect(app.countryElement('jp')).toHaveAttribute('aria-label', 'Japan: Spirited Away');
      await expect(app.countryElement('br')).toHaveAttribute('aria-label', 'Brazil: no film yet');
    });
  });

  test('TC-49 Dialogs move, keep and return focus', tc('TC-49'), async ({ app, page }) => {
    await app.open(PICKS);

    await test.step('Focus France on the map and press Enter', async () => {
      await tabUntil(page, `!!el.closest('#map-svg')`);
      await page.evaluate('focusMapCountry("fr")'); // stands in for arrowing across the map
      expect(await focusedId(page)).toBe('fr');
      await page.keyboard.press('Enter');
    });

    await test.step('Focus is in the dialog, which is announced as "France"', async () => {
      await expect(page.getByRole('dialog', { name: 'France' })).toBeVisible();
      expect(await page.evaluate(() => document.getElementById('modal-card')!.contains(document.activeElement))).toBe(true);
    });

    await test.step('Tab 15 times: focus never reaches the page behind the dialog', async () => {
      // After the last button, Tab passes through <body> (the browser's own toolbar in a real
      // window, as with a native modal <dialog>) and comes back to the first one.
      const stops: string[] = [];
      for (let i = 0; i < 15; i++) {
        await page.keyboard.press('Tab');
        const where = await page.evaluate(() => {
          const el = document.activeElement!;
          if (el === document.body) return 'browser';
          return document.getElementById('modal-card')!.contains(el) ? 'dialog' : 'behind: ' + (el.getAttribute('aria-label') || el.tagName);
        });
        stops.push(where);
      }
      expect(stops.filter((s) => s.startsWith('behind'))).toEqual([]);
      expect(stops.filter((s) => s === 'dialog').length).toBeGreaterThanOrEqual(12);
    });

    await test.step('Esc closes it and focus returns to France', async () => {
      await page.keyboard.press('Escape');
      await app.expectDialogClosed();
      expect(await focusedId(page)).toBe('fr');
    });
  });

  test('TC-50 Closed dialogs are not reachable', tc('TC-50'), async ({ app, page }) => {
    await app.open();

    await test.step('Tab through the whole page: focus never lands in a closed dialog', async () => {
      const visited: string[] = [];
      for (let i = 0; i < 60; i++) {
        await page.keyboard.press('Tab');
        const where = await page.evaluate(() => {
          const el = document.activeElement!;
          const overlay = el.closest('.modal-overlay');
          return { overlay: overlay ? overlay.id : '', label: el.getAttribute('aria-label') || el.textContent!.trim().slice(0, 30) || el.tagName };
        });
        expect(where.overlay, `focus on "${where.label}"`).toBe('');
        visited.push(where.label);
      }
      test.info().annotations.push({ type: 'Tab order', description: [...new Set(visited)].join(' → ') });
    });

    await test.step('Closed overlays are inert', async () => {
      for (const id of ['modal-overlay', 'reset-overlay', 'welcome-overlay']) {
        expect(await page.locator('#' + id).evaluate((el) => (el as HTMLElement).inert), id).toBe(true);
      }
    });
  });

  test('TC-51 List tiles and dialog buttons work by keyboard and have names', tc('TC-51'), async ({ app, page }) => {
    await app.open(PICKS);
    await app.showList();

    await test.step('Tiles are buttons named by their text', async () => {
      await expect(page.getByRole('button', { name: 'France Amélie 2001 · Jean-Pierre Jeunet', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Brazil No film yet', exact: true })).toBeVisible();
    });

    await test.step('Tab to a tile and press Enter: its dialog opens', async () => {
      await tabUntil(page, `!!el.closest('#list-body')`);
      await expect(page.locator('#list-body :focus')).toHaveAttribute('data-fk', 'tile-af'); // Afghanistan comes first
      await page.locator('[data-fk="tile-fr"]').focus();
      await page.keyboard.press('Enter');
      await app.expectDialogFor('France');
    });

    await test.step('Close, favourite and remove buttons have names', async () => {
      await expect(app.dialog.getByRole('button', { name: 'Close' })).toBeVisible();
      await expect(app.dialog.getByRole('button', { name: 'Favorite: Amélie (2001)' })).toBeVisible();
      await expect(app.dialog.getByRole('button', { name: 'Remove Amélie (2001)' })).toBeVisible();
    });

    await test.step('Tab to the star and press Enter: it reports on/off and keeps focus', async () => {
      await app.dialog.getByRole('button', { name: '+ Add another film' }).focus();
      await page.keyboard.press('Enter');
      await app.titleInput.fill('La Haine');
      await app.closeSuggestions();
      await page.keyboard.press('Enter'); // submits the form
      await expect(app.dialog.locator('.movie-row')).toHaveCount(2);

      await app.dialog.getByRole('button', { name: 'Close' }).focus();
      await tabUntil(page, `el.getAttribute('aria-label') === 'Favorite: La Haine'`, 10);
      const star = app.dialog.getByRole('button', { name: 'Favorite: La Haine' });
      await expect(star).toHaveAttribute('aria-pressed', 'false');
      await page.keyboard.press('Enter');
      await expect(star).toHaveAttribute('aria-pressed', 'true');
      await expect(star).toBeFocused();
      await expect(app.dialog.getByRole('button', { name: 'Favorite: Amélie (2001)' })).toHaveAttribute('aria-pressed', 'false');
    });
  });

  test('TC-52 Film title field works as a combobox for screen readers', tc('TC-52'), async ({ app, page }) => {
    await app.open();
    await app.waitForFilmDatabase();

    await test.step('Open France, add film, type "La Haine"', async () => {
      await app.openCountry('France');
      await app.startAddingFilm();
      await app.typeTitle('La Haine');
    });

    await test.step('The field is a "Film title" combobox, expanded, with the result count announced', async () => {
      await expect(page.getByRole('combobox', { name: 'Film title' })).toHaveAttribute('aria-expanded', 'true');
      await expect(page.getByRole('listbox', { name: 'Film suggestions' })).toBeVisible();
      const count = await app.suggestions.count();
      await expect(page.locator('#suggest-live')).toHaveText(
        `${count} suggestion${count === 1 ? '' : 's'}. Use the up and down arrows to choose.`
      );
    });

    await test.step('Arrow Down: the highlighted suggestion is the active descendant', async () => {
      await app.titleInput.press('ArrowDown');
      await expect(app.titleInput).toHaveAttribute('aria-activedescendant', 'suggest-opt-0');
      await expect(page.locator('#suggest-opt-0')).toHaveAttribute('aria-selected', 'true');
    });
  });

  test('TC-53 No automated accessibility violations', tc('TC-53'), async ({ app, page }) => {
    test.setTimeout(180_000);
    const picks = { ...PICKS, fr: { movies: [{ ...PICKS.fr.movies[0], posterUrl: POSTER_URL }], favoriteId: 'm1' } };
    await app.open(picks);

    const scan = async (label: string) => {
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      const summary = violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`);
      expect.soft(summary, label).toEqual([]);
    };

    for (const width of [375, 1280]) {
      for (const theme of ['light', 'dark'] as const) {
        await test.step(`${width} px, ${theme} theme`, async () => {
          await page.setViewportSize({ width, height: width < 600 ? 812 : 800 });
          await page.evaluate((t) => localStorage.setItem('theme-pref', t), theme);
          await app.reload();
          await scan(`map view, ${width}px ${theme}`);

          await app.showList();
          await scan(`list view, ${width}px ${theme}`);
          await app.showMap();

          await app.openCountry('France');
          await waitForDialogMotion(page);
          await scan(`country dialog, ${width}px ${theme}`);

          await app.startAddingFilm();
          await scan(`add form, ${width}px ${theme}`);
          await app.closeDialog();

          await page.getByRole('button', { name: 'About Cinemap' }).click();
          await waitForDialogMotion(page);
          await scan(`About, ${width}px ${theme}`);
          await page.keyboard.press('Escape');

          await app.resetButton.click();
          await waitForDialogMotion(page);
          await scan(`Reset dialog, ${width}px ${theme}`);
          await page.keyboard.press('Escape');
        });
      }
    }
  });

  test.describe('with reduced motion', () => {
    test.use({ contextOptions: { reducedMotion: 'reduce' } });

    test('TC-54 Reduced motion: dialogs and map zoom do not animate', tc('TC-54'), async ({ app, page }) => {
      const picks = { ...PICKS, fr: { movies: [{ ...PICKS.fr.movies[0], posterUrl: POSTER_URL }], favoriteId: 'm1' } };
      await app.open(picks);

      await test.step('Dialogs appear without sliding', async () => {
        await app.openCountry('France');
        const card = page.locator('#modal-card');
        expect(await card.evaluate((el) => getComputedStyle(el).transform)).toBe('none');
        expect(await card.evaluate((el) => getComputedStyle(el).transitionDuration.split(',').every((d) => parseFloat(d) === 0))).toBe(true);
        await app.closeDialog();
      });

      await test.step('Map zoom jumps without animating', async () => {
        await app.zoomButton('Reset view').click(); // opening France by search framed it
        expect(await app.scale()).toBeCloseTo(1, 2);
        await app.zoomButton('Zoom in').click();
        expect(await page.evaluate('mapAnimFrame')).toBeNull();
        expect(await app.scale()).toBeCloseTo(1.4, 2);
      });
    });

    test('TC-54 Reduced motion: posters do not zoom on hover', tc('TC-54'), async ({ app, page }) => {
      // Known bug: the reduced-motion CSS removes the transition but keeps the 1.04 hover scale.
      // Fix: inside @media (prefers-reduced-motion: reduce) add
      //   .list-row.picked:hover .tile-poster { transform: none; }
      // then delete this test.fail line.
      test.fail(true, 'Known bug: poster still scales on hover with reduced motion');
      const picks = { ...PICKS, fr: { movies: [{ ...PICKS.fr.movies[0], posterUrl: POSTER_URL }], favoriteId: 'm1' } };
      await app.open(picks);

      await test.step('Hover the France tile: the poster does not zoom', async () => {
        await app.showList();
        await app.tile('fr').hover();
        await page.waitForTimeout(300);
        expect(await app.tile('fr').locator('.tile-poster').evaluate((el) => getComputedStyle(el).transform)).toBe('none');
      });
    });
  });
});

// Dialog entrances fade/slide for ~200 ms; scan once they have settled so axe sees final colours.
async function waitForDialogMotion(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
}

