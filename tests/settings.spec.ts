import { test, expect, tc } from './support/fixtures';

test.describe('Settings and onboarding', () => {
  test('TC-45 Theme toggle is remembered', tc('TC-45'), async ({ app, page }) => {
    // Records the theme of the very first frame the browser paints, to catch a flash of light theme.
    await page.addInitScript(() => {
      requestAnimationFrame(() => {
        (window as any).__firstFrameDark = document.documentElement.classList.contains('theme-dark');
      });
    });
    await app.open();
    const themeButton = page.locator('#theme-toggle');
    const html = page.locator('html');

    await test.step('Press the theme button: the page turns dark', async () => {
      await expect(html).not.toHaveClass(/\btheme-dark\b/);
      await themeButton.click();
      await expect(html).toHaveClass(/\btheme-dark\b/);
      await expect(themeButton).toHaveAttribute('aria-pressed', 'true');
    });

    await test.step('Reload: still dark, from the very first frame', async () => {
      await app.reload();
      await expect(html).toHaveClass(/\btheme-dark\b/);
      await expect.poll(() => page.evaluate(() => (window as any).__firstFrameDark)).toBe(true);
    });

    await test.step('Press again: back to light', async () => {
      await themeButton.click();
      await expect(html).not.toHaveClass(/\btheme-dark\b/);
      await expect(themeButton).toHaveAttribute('aria-pressed', 'false');
      await app.reload();
      await expect(html).not.toHaveClass(/\btheme-dark\b/);
    });
  });

  test('TC-46 Welcome sheet on first visit and About button', tc('TC-46'), async ({ app, page }) => {
    const welcome = page.getByRole('dialog', { name: 'cinemap' });

    await test.step('First visit: the welcome sheet opens with focus inside it', async () => {
      await app.openFirstVisit();
      await expect(app.welcomeOverlay).toHaveClass(/\bopen\b/);
      await expect(welcome).toBeVisible();
      await expect.poll(() => app.welcomeOverlay.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    });

    await test.step('Press "Got it — let’s explore"', async () => {
      await welcome.getByRole('button', { name: 'Got it — let’s explore' }).click();
      await expect(app.welcomeOverlay).not.toHaveClass(/\bopen\b/);
    });

    await test.step('It does not come back after a reload', async () => {
      await app.reload();
      await page.waitForTimeout(300); // the first-visit check is async; give it time to (wrongly) open
      await expect(app.welcomeOverlay).not.toHaveClass(/\bopen\b/);
    });

    await test.step('About reopens it; Esc closes it and focus returns to About', async () => {
      // Opened from the keyboard, where returning focus matters. (Safari doesn't focus a button
      // when it is clicked, so after a mouse click there is no focus to return.)
      const about = page.getByRole('button', { name: 'About Cinemap' });
      await about.focus();
      await page.keyboard.press('Enter');
      await expect(app.welcomeOverlay).toHaveClass(/\bopen\b/);
      await page.keyboard.press('Escape');
      await expect(app.welcomeOverlay).not.toHaveClass(/\bopen\b/);
      await expect(about).toBeFocused();
    });
  });

  test('TC-47 Set and remove an OMDb API key', tc('TC-47'), async ({ app, page }) => {
    await app.open();
    const status = page.locator('#key-status');

    await test.step('Open About', async () => {
      await page.getByRole('button', { name: 'About Cinemap' }).click();
      await expect(status).toHaveText('no IMDb key set');
    });

    await test.step('Press the key button, enter a key, OK', async () => {
      page.once('dialog', (d) => d.accept('TEST-KEY-123'));
      await page.getByRole('button', { name: 'Set free API key' }).click();
      await expect(status).toHaveText('IMDb key set ✓');
      expect(await page.evaluate(() => localStorage.getItem('omdb-api-key'))).toBe('TEST-KEY-123');
    });

    await test.step('Repeat with an empty value: the key is removed', async () => {
      page.once('dialog', (d) => {
        expect(d.type()).toBe('prompt');
        expect(d.defaultValue()).toBe('TEST-KEY-123');
        d.accept('');
      });
      await page.getByRole('button', { name: 'Set free API key' }).click();
      await expect(status).toHaveText('no IMDb key set');
    });
  });
});
