import { CDPSession } from '@playwright/test';
import { test, expect, tc } from './support/fixtures';
import { PICKS, POSTER_URL } from './helpers';

test.describe('World map', () => {
  test('TC-01 Map loads with progress counter and filled countries', tc('TC-01'), async ({ app, page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

    await test.step('Open the app with France and Japan picked', async () => {
      await app.open(PICKS);
    });

    await test.step('Progress reads "2 / 176 countries with a film"', async () => {
      await expect(page.locator('.progress')).toContainText('2 / 176');
      await expect(page.locator('.progress')).toContainText('countries with a film');
    });

    await test.step('France and Japan are filled; other countries are not', async () => {
      await expect(app.countryElement('fr')).toHaveClass(/\bhas-movie\b/);
      await expect(app.countryElement('jp')).toHaveClass(/\bhas-movie\b/);
      await expect(app.countryElement('br')).not.toHaveClass(/\bhas-movie\b/);
      await expect(page.locator('#map-svg .has-movie')).toHaveCount(2);
    });

    await test.step('The browser console has no errors', async () => {
      expect(consoleErrors.filter((e) => !e.includes('net::ERR_FAILED'))).toEqual([]);
    });
  });

  test('TC-02 Clicking a country opens its dialog', tc('TC-02'), async ({ app }) => {
    await app.open();

    await test.step('Click Brazil on the map', async () => {
      await app.country('br').click();
    });

    await test.step('The Brazil dialog shows its empty state', async () => {
      await app.expectDialogFor('Brazil');
      await expect(app.dialog).toContainText('No film added yet for Brazil.');
      await expect(app.dialog.getByRole('button', { name: 'Add film', exact: true })).toBeVisible();
      await expect(app.dialog.getByRole('button', { name: 'Surprise me' })).toBeVisible();
    });
  });

  test('TC-03 Zoom in, zoom out and reset view buttons', tc('TC-03'), async ({ app }) => {
    await app.open();
    const zoomIn = app.zoomButton('Zoom in');
    const zoomOut = app.zoomButton('Zoom out');

    await test.step('Zoom out at the whole-world view does nothing', async () => {
      await zoomOut.click();
      await app.mapSettled();
      expect(await app.scale()).toBeCloseTo(1, 2);
    });

    await test.step('Zoom in twice: 1.4x, then 1.96x', async () => {
      await zoomIn.click();
      await app.mapSettled();
      expect(await app.scale()).toBeCloseTo(1.4, 2);
      await zoomIn.click();
      await app.mapSettled();
      expect(await app.scale()).toBeCloseTo(1.96, 2);
    });

    await test.step('Zoom out once: back to 1.4x', async () => {
      await zoomOut.click();
      await app.mapSettled();
      expect(await app.scale()).toBeCloseTo(1.4, 2);
    });

    await test.step('Zoom in stops at 8x, even when pressed quickly', async () => {
      // Presses made while a zoom is still animating must add up, not restart from the half-way view
      for (let i = 0; i < 8; i++) await zoomIn.click({ delay: 0 });
      await app.mapSettled();
      expect(await app.scale()).toBeCloseTo(8, 2);
    });

    await test.step('Reset view returns to the whole world', async () => {
      await app.zoomButton('Reset view').click();
      await app.mapSettled();
      expect(await app.scale()).toBeCloseTo(1, 2);
    });
  });

  test('TC-04 Mouse wheel zoom and drag to pan', tc('TC-04'), async ({ app, page }) => {
    await app.open();
    const germany = await app.countryCenter('de');

    await test.step('Wheel over Germany zooms in towards the pointer', async () => {
      await page.mouse.move(germany.x, germany.y);
      await page.mouse.wheel(0, -300);
      await expect.poll(() => app.scale()).toBeGreaterThan(1.5);
      const after = await app.countryCenter('de');
      // The point under the pointer stays put (within a few pixels)
      expect(Math.hypot(after.x - germany.x, after.y - germany.y)).toBeLessThan(6);
    });

    const before = await app.viewBox();

    await test.step('Drag with the mouse and release over a country', async () => {
      const start = await app.countryCenter('de');
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.mouse.move(start.x - 60, start.y + 10, { steps: 8 });
      await page.mouse.move(start.x - 120, start.y + 20, { steps: 8 });
      await page.mouse.up();
    });

    await test.step('The map panned and no dialog opened', async () => {
      const after = await app.viewBox();
      expect(after.x).toBeGreaterThan(before.x);
      await app.expectDialogClosed();
    });
  });

  test.describe('on a touch screen', () => {
    test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

    test('TC-05 Pinch to zoom and one-finger pan on touch', tc('TC-05'), async ({ app, page, browserName }) => {
      test.skip(browserName !== 'chromium', 'Multi-finger touch needs the Chrome DevTools Protocol, which only Chromium has');
      await app.open();
      const cdp = await page.context().newCDPSession(page);
      const centre = await app.countryCenter('de');

      await test.step('Pinch out over Europe', async () => {
        await touch(cdp, 'touchStart', [[centre.x - 20, centre.y], [centre.x + 20, centre.y]]);
        for (let d = 20; d <= 80; d += 10) {
          await touch(cdp, 'touchMove', [[centre.x - d, centre.y], [centre.x + d, centre.y]]);
        }
        await touch(cdp, 'touchEnd', []);
      });

      await test.step('The map zoomed around the pinch centre', async () => {
        expect(await app.scale()).toBeGreaterThan(3);
        const after = await app.countryCenter('de');
        expect(Math.hypot(after.x - centre.x, after.y - centre.y)).toBeLessThan(10);
      });

      const before = await app.viewBox();

      await test.step('Drag with one finger', async () => {
        const p = await app.countryCenter('de');
        await touch(cdp, 'touchStart', [[p.x, p.y]]);
        for (let i = 1; i <= 6; i++) await touch(cdp, 'touchMove', [[p.x - i * 15, p.y]]);
        await touch(cdp, 'touchEnd', []);
      });

      await test.step('The map panned and no country opened', async () => {
        const after = await app.viewBox();
        expect(after.x).toBeGreaterThan(before.x);
        await app.expectDialogClosed();
      });
    });

    test('TC-06 Touch: tiny countries zoom in before opening', tc('TC-06'), async ({ app, page }) => {
      await app.open();

      await test.step('First tap on Luxembourg zooms in; no dialog opens', async () => {
        const lu = await app.countryCenter('lu');
        expect(lu.size, 'Luxembourg is tiny at the whole-world view').toBeLessThan(10);
        await page.touchscreen.tap(lu.x, lu.y);
        await app.mapSettled();
        expect(await app.scale()).toBeGreaterThan(1.5);
        await app.expectDialogClosed();
      });

      await test.step('Second tap opens the Luxembourg dialog', async () => {
        const lu = await app.countryCenter('lu');
        await page.touchscreen.tap(lu.x, lu.y);
        await app.expectDialogFor('Luxembourg');
        await app.closeDialog();
      });

      await test.step('After Reset view, Brazil opens on the first tap', async () => {
        await app.zoomButton('Reset view').click();
        await app.mapSettled();
        const br = await app.countryCenter('br');
        await page.touchscreen.tap(br.x, br.y);
        await app.expectDialogFor('Brazil');
        await app.closeDialog();
      });

      await test.step('Tapping open ocean does nothing', async () => {
        const ocean = await page.evaluate(findOpenOcean);
        expect(ocean, 'an ocean point far from any country').not.toBeNull();
        await page.touchscreen.tap(ocean!.x, ocean!.y);
        await page.waitForTimeout(400); // give a (wrong) zoom animation time to start
        expect(await app.scale()).toBeCloseTo(1, 2);
        await app.expectDialogClosed();
      });
    });
  });

  test('TC-07 Mouse: tiny countries open on the first click', tc('TC-07'), async ({ app, page }) => {
    await app.open();

    await test.step('Click Luxembourg on the whole-world map', async () => {
      const lu = await app.countryCenter('lu');
      expect(lu.size).toBeLessThan(10);
      await page.mouse.click(lu.x, lu.y);
    });

    await test.step('The Luxembourg dialog opens straight away', async () => {
      await app.expectDialogFor('Luxembourg');
      expect(await app.scale()).toBeCloseTo(1, 2);
    });
  });

  test('TC-08 Hover caption shows the country name', tc('TC-08'), async ({ app, page }) => {
    await app.open();

    await test.step('Hover Germany: the caption says "Germany"', async () => {
      const de = await app.countryCenter('de');
      await page.mouse.move(de.x, de.y, { steps: 4 });
      await expect(app.hoverCaption).toHaveText('Germany');
    });

    await test.step('Move off the map: the caption clears', async () => {
      await page.mouse.move(5, 5, { steps: 4 });
      await expect(app.hoverCaption).toHaveText('');
    });
  });

  test('TC-61 Posters switch fills picked countries with their posters', tc('TC-61'), async ({ app, page }) => {
    const fill = (code: string) => app.countryElement(code).evaluate((el) => getComputedStyle(el).fill);
    // France's film has a poster; Japan's has none.
    await app.open({ ...PICKS, fr: { ...PICKS.fr, movies: [{ ...PICKS.fr.movies[0], posterUrl: POSTER_URL }] } });
    // The red a picked country settles on. (Fills fade for 120 ms, so read it off a fresh element
    // that has nothing to fade from, and poll the real countries.)
    const red = await page.evaluate(() => {
      const probe = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      probe.id = 'probe';
      probe.setAttribute('class', 'has-movie');
      document.getElementById('map-svg')!.appendChild(probe);
      const value = getComputedStyle(probe).fill;
      probe.remove();
      return value;
    });

    await test.step('The "Posters" switch is off: picked countries are plain red', async () => {
      await expect(app.posterSwitch).toHaveAttribute('aria-checked', 'false');
      await expect.poll(() => fill('fr')).toBe(red);
    });

    await test.step('Turn it on: France shows its poster, Japan stays red', async () => {
      await app.posterSwitch.click();
      await expect(app.posterSwitch).toHaveAttribute('aria-checked', 'true');
      expect(await fill('fr')).toContain('#poster-fr');
      await expect(page.locator('#poster-fr image')).toHaveAttribute('href', POSTER_URL);
      await expect.poll(() => fill('jp')).toBe(red);
    });

    await test.step('Reload: the switch stays on', async () => {
      await app.reload();
      await expect(app.posterSwitch).toHaveAttribute('aria-checked', 'true');
      expect(await fill('fr')).toContain('#poster-fr');
    });

    await test.step('Turn it off: France is plain red again', async () => {
      await app.posterSwitch.click();
      await expect(app.posterSwitch).toHaveAttribute('aria-checked', 'false');
      await expect.poll(() => fill('fr')).toBe(red);
      expect(await page.evaluate(() => localStorage.getItem('map-fill'))).toBe('color');
    });
  });
});

// One CDP touch event. Playwright's touchscreen only taps, so pinch and drag go through CDP.
async function touch(cdp: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', points: [number, number][]) {
  await cdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: points.map(([x, y], id) => ({ x, y, id })),
  });
}

// A point inside the map, on no country, at least 30 px from every country's box.
function findOpenOcean() {
  const svg = document.getElementById('map-svg')!.getBoundingClientRect();
  const boxes = [...document.querySelectorAll('#map-svg [id]')].map((el) => el.getBoundingClientRect()).filter((r) => r.width);
  for (let y = svg.top + 20; y < svg.bottom - 20; y += 10) {
    for (let x = svg.left + 20; x < svg.right - 20; x += 10) {
      const far = boxes.every((r) => Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)) > 30);
      if (far) return { x, y };
    }
  }
  return null;
}
