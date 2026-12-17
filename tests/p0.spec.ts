import { test, expect } from '@playwright/test';
import { openApp, mockNetwork, country, waitForMovieDb, PICKS } from './helpers';

test('a save that hits the storage quota shows an error and is not shown as saved', async ({ page }) => {
  await openApp(page);
  // Simulate a full localStorage for picks only
  await page.evaluate(() => {
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (k.startsWith('movie:')) throw new DOMException('quota', 'QuotaExceededError');
      return orig.call(this, k, v);
    };
  });

  await country(page, 'fr').click();
  const modal = page.locator('#modal-overlay');
  await modal.getByRole('button', { name: 'Add film', exact: true }).click();
  await page.locator('#f-title').fill('La Haine');
  await page.keyboard.press('Escape'); // close the suggestion dropdown
  await page.locator('button.save').click();

  await expect(page.locator('#dup-warning')).toContainText('storage is full');
  await expect(page.locator('#f-title')).toBeVisible(); // still on the form, not the saved view
  await expect(page.locator('#map-svg #fr')).not.toHaveClass(/has-movie/);
  expect(await page.evaluate(() => localStorage.getItem('movie:fr'))).toBeNull();
});

test('country matching is exact, not substring', async ({ page }) => {
  await openApp(page);
  const r = await page.evaluate(() => {
    const m = (window as any).countryStringsMatch as (a: string, b: string) => boolean;
    return {
      nigeriaIsNotNiger: m('Nigeria', 'Niger'),
      romaniaIsNotOman: m('Romania', 'Oman'),
      eqGuineaIsNotGuinea: m('Equatorial Guinea', 'Guinea'),
      pngIsNotGuinea: m('Papua New Guinea', 'Guinea'),
      southSudanIsNotSudan: m('South Sudan', 'Sudan'),
      somaliaIsNotMali: m('Somalia', 'Mali'),
      usAlias: m('United States of America', 'United States'),
      eswatiniAlias: m('Swaziland', 'Eswatini'),
      ivoryAccents: m("Cote D'Ivoire", "Cote d'Ivoire"),
      exact: m('France', 'France'),
    };
  });
  expect(r).toEqual({
    nigeriaIsNotNiger: false, romaniaIsNotOman: false, eqGuineaIsNotGuinea: false,
    pngIsNotGuinea: false, southSudanIsNotSudan: false, somaliaIsNotMali: false,
    usAlias: true, eswatiniAlias: true, ivoryAccents: true, exact: true,
  });
});

test('Surprise pool for Oman contains no Romanian-only films', async ({ page }) => {
  await openApp(page);
  await waitForMovieDb(page);
  const leaked = await page.evaluate(`
    localPoolFor('Oman').filter(r => r.countries.includes('Romania') && !r.countries.includes('Oman')).length
  `);
  expect(leaked).toBe(0);
});

test('Esc with the suggestion dropdown open keeps the modal open', async ({ page }) => {
  await openApp(page);
  await country(page, 'fr').click();
  const modal = page.locator('#modal-overlay');
  await modal.getByRole('button', { name: 'Add film', exact: true }).click();
  await page.locator('#f-title').fill('La Haine');
  await expect(page.locator('#suggest-dropdown')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.locator('#suggest-dropdown')).toBeHidden();
  await expect(modal).toHaveClass(/open/);

  await page.keyboard.press('Escape'); // second Esc closes the modal as before
  await expect(modal).not.toHaveClass(/open/);
});

test('welcome button is styled as a real button', async ({ page }) => {
  await mockNetwork(page);
  await page.goto('/');
  const btn = page.getByRole('button', { name: /Got it/ });
  await expect(btn).toBeVisible();
  // Same treatment as the other primary buttons (it used to render 17px tall, unpadded)
  await expect(btn).not.toHaveCSS('border-radius', '0px');
  await expect(btn).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  const box = await btn.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(40);
});

test('large posters are downscaled before being embedded', async ({ page }) => {
  await openApp(page, PICKS);
  const result = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 1000; c.height = 1500;
    const ctx = c.getContext('2d')!;
    for (let i = 0; i < 2000; i++) { // noisy content so the PNG is large
      ctx.fillStyle = `hsl(${i % 360},70%,50%)`;
      ctx.fillRect(Math.random() * 1000, Math.random() * 1500, 40, 40);
    }
    const big = c.toDataURL('image/png');
    const small: string = await (window as any).downscalePosterDataUrl(big);
    const img = new Image();
    await new Promise((r) => { img.onload = r; img.src = small; });
    return { bigLen: big.length, smallLen: small.length, width: img.naturalWidth, type: small.slice(0, 16) };
  });
  expect(result.width).toBe(185);
  expect(result.type).toMatch(/^data:image\/jpeg[;,]/);
  expect(result.smallLen).toBeLessThan(result.bigLen / 5);
});
