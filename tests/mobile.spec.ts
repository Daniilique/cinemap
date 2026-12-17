import { Page } from '@playwright/test';
import { test, expect, tc } from './support/fixtures';
import { PICKS } from './helpers';

test.use({ hasTouch: true, isMobile: true });

/**
 * Visible, enabled controls whose touch area is under 44×44 px. The touch area includes an
 * absolutely positioned ::after that reaches past the element (used to grow small buttons).
 * Links inside running text are exempt (WCAG 2.5.8 "inline" exception).
 */
function smallTapTargets(page: Page) {
  return page.evaluate(() => {
    const out: string[] = [];
    const els = document.querySelectorAll<HTMLElement>('button, a[href], input:not([type=file]), .list-row');
    for (const el of els) {
      if (el.closest('[inert]') || (el as HTMLButtonElement).disabled) continue;
      if (el.matches('a') && el.closest('p')) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      let w = r.width, h = r.height;
      const after = getComputedStyle(el, '::after');
      if (after.content !== 'none' && after.position === 'absolute') {
        const grow = (v: string) => Math.max(0, -parseFloat(v) || 0);
        w += grow(after.left) + grow(after.right);
        h += grow(after.top) + grow(after.bottom);
      }
      if (w < 44 || h < 44) {
        const name = (el.getAttribute('aria-label') || el.textContent || (el as HTMLInputElement).placeholder || el.id).trim().replace(/\s+/g, ' ').slice(0, 30);
        out.push(`"${name}" ${Math.round(w)}×${Math.round(h)}`);
      }
    }
    return [...new Set(out)];
  });
}

const hasHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > innerWidth);

const inputFontSizes = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLInputElement>('input:not([type=file])')]
      .filter((i) => i.getBoundingClientRect().width && !i.closest('[inert]'))
      .map((i) => ({ field: i.getAttribute('aria-label') || i.id, size: parseFloat(getComputedStyle(i).fontSize) }))
  );

test.describe('Phones', () => {
  test('TC-55 Phone layout and tap targets', tc('TC-55'), async ({ app, page }) => {
    await app.open(PICKS);

    for (const [width, height] of [[320, 568], [375, 812], [393, 852]]) {
      await test.step(`${width}×${height}`, async () => {
        await page.setViewportSize({ width, height });
        await app.reload();

        await test.step('Map view: no sideways scrolling, tap targets at least 44 px', async () => {
          expect(await hasHorizontalScroll(page)).toBe(false);
          expect.soft(await smallTapTargets(page), `map view at ${width}px`).toEqual([]);
          for (const f of await inputFontSizes(page)) expect.soft(f.size, `${f.field} font size`).toBeGreaterThanOrEqual(16);
        });

        await test.step('List view', async () => {
          await app.showList();
          expect(await hasHorizontalScroll(page)).toBe(false);
          expect.soft(await smallTapTargets(page), `list view at ${width}px`).toEqual([]);
          await app.showMap();
        });

        await test.step('Country dialog opens as a bottom sheet', async () => {
          await app.openCountry('France');
          await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
          const card = (await page.locator('#modal-card').boundingBox())!;
          expect(Math.abs(card.y + card.height - height)).toBeLessThanOrEqual(2);
          expect(card.width).toBeGreaterThanOrEqual(width - 2);
          expect.soft(await smallTapTargets(page), `country dialog at ${width}px`).toEqual([]);
        });

        await test.step('Add form: 16 px text in every field (no iOS zoom on focus)', async () => {
          await app.startAddingFilm();
          await app.dialog.getByRole('button', { name: /Add details manually/ }).click();
          for (const f of await inputFontSizes(page)) expect.soft(f.size, `${f.field} font size`).toBeGreaterThanOrEqual(16);
          expect.soft(await smallTapTargets(page), `add form at ${width}px`).toEqual([]);
          expect(await hasHorizontalScroll(page)).toBe(false);
          await app.closeDialog();
        });
      });
    }
  });

  test.describe('in landscape', () => {
    test.use({ viewport: { width: 844, height: 390 } });

    test('TC-56 Phone in landscape', tc('TC-56'), async ({ app, page }) => {
      await app.open();

      await test.step('Compact header: no big title', async () => {
        await expect(page.locator('.hero-title')).toBeHidden();
        await expect(page.locator('#progress-count')).toBeVisible();
      });

      await test.step('Map at least 190 px tall, all zoom buttons inside it, legend hidden', async () => {
        const map = (await app.map.boundingBox())!;
        expect(map.height).toBeGreaterThanOrEqual(190);
        const card = (await page.locator('#map-card').boundingBox())!;
        for (const name of ['Zoom in', 'Zoom out', 'Reset view'] as const) {
          const b = (await app.zoomButton(name).boundingBox())!;
          expect(b.y, `${name} top`).toBeGreaterThanOrEqual(card.y);
          expect(b.y + b.height, `${name} bottom`).toBeLessThanOrEqual(card.y + card.height);
          expect(b.x + b.width, `${name} right`).toBeLessThanOrEqual(card.x + card.width);
        }
        await expect(page.locator('.map-legend')).toBeHidden();
        expect(await hasHorizontalScroll(page)).toBe(false);
      });
    });
  });
});
