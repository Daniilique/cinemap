import { test, expect, tc } from './support/fixtures';

const DB_FILE = /\/movies\.jsonl\.gz$/;

test.describe('Film database loading', () => {
  test('TC-57 Film database loads off the main thread', tc('TC-57'), async ({ app, page, browserName }) => {
    test.skip(browserName !== 'chromium', 'CPU slowdown and heap size need the Chrome DevTools Protocol, which only Chromium has');
    test.setTimeout(120_000);

    await test.step('Slow the CPU down 4x and record long main-thread tasks', async () => {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await page.addInitScript(() => {
        (window as any).__longTasks = [];
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) (window as any).__longTasks.push({ start: e.startTime, duration: e.duration });
        }).observe({ type: 'longtask', buffered: true });
      });
    });

    let loadStart = 0;
    await test.step('Open the app, start the database and use the map while it loads', async () => {
      await app.open();
      loadStart = (await page.evaluate(() => performance.now())) as number;
      await page.evaluate('startMovieDatabase()');
      // The map keeps answering while the database loads
      for (let i = 0; i < 3; i++) {
        const before = await app.scale();
        await app.zoomButton('Zoom in').click();
        await expect.poll(() => app.scale(), { timeout: 2_000 }).toBeGreaterThan(before);
      }
      await app.waitForFilmDatabase();
    });

    await test.step('The database has all its titles', async () => {
      const size = (await page.evaluate('movieDbSize')) as number;
      test.info().annotations.push({ type: 'Titles', description: size.toLocaleString('en') });
      expect(size).toBeGreaterThan(200_000);
    });

    await test.step('No main-thread task over 200 ms while it loaded', async () => {
      const tasks = ((await page.evaluate(() => (window as any).__longTasks)) as { start: number; duration: number }[])
        .filter((t) => t.start >= loadStart);
      const longest = Math.max(0, ...tasks.map((t) => t.duration));
      test.info().annotations.push({ type: 'Longest task while loading', description: `${Math.round(longest)} ms (4x CPU slowdown)` });
      expect(longest).toBeLessThan(200);
    });

    await test.step('The parsed titles live in the worker, not on the page', async () => {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('HeapProfiler.collectGarbage');
      const { usedSize } = await cdp.send('Runtime.getHeapUsage');
      test.info().annotations.push({ type: 'Page heap', description: `${(usedSize / 1e6).toFixed(1)} MB` });
      expect(usedSize).toBeLessThan(30e6);
    });
  });

  test('TC-58 Film database works without Web Workers', tc('TC-58'), async ({ app, page }) => {
    await test.step('Remove Web Worker support before the app loads', async () => {
      await page.addInitScript(() => { delete (window as any).Worker; });
      await app.open();
      expect(await page.evaluate(() => typeof (window as any).Worker)).toBe('undefined');
    });

    await test.step('The database still loads, on the main thread', async () => {
      await app.waitForFilmDatabase();
      expect(await page.evaluate('movieDbSize')).toBeGreaterThan(200_000);
    });

    await test.step('Search "La Haine" in France works', async () => {
      await app.openCountry('France');
      await app.startAddingFilm();
      await app.typeTitle('La Haine');
      await expect(app.suggestions.first().locator('.suggest-title')).toHaveText('La Haine');
      await expect(app.suggestions.first().locator('.suggest-country-match')).toHaveText('France');
    });
  });

  test('TC-59 Data Saver delays the 10 MB download', tc('TC-59'), async ({ app, page }) => {
    const dbRequests: string[] = [];
    page.on('request', (r) => { if (DB_FILE.test(r.url())) dbRequests.push(r.url()); });

    await test.step('Turn Data Saver on and open the app', async () => {
      await page.addInitScript(() => {
        Object.defineProperty(Navigator.prototype, 'connection', {
          configurable: true,
          get: () => ({ saveData: true, effectiveType: '4g', addEventListener() {}, removeEventListener() {} }),
        });
      });
      await app.open();
    });

    await test.step('Wait 5 seconds: nothing is downloaded', async () => {
      await page.waitForTimeout(5_000); // longer than the 3 s idle-start timeout used without Data Saver
      expect(dbRequests).toEqual([]);
    });

    await test.step('Opening a country starts the download', async () => {
      const download = page.waitForRequest(DB_FILE);
      await app.openCountry('Brazil');
      await download;
    });
  });
});
