import { expect, Locator, Page } from '@playwright/test';
import { mockNetwork, openApp, Picks, seedStorage, waitForMovieDb } from '../helpers';

/**
 * Page object for CINEMAP: what a person sees and does, so specs read like the test plan.
 * Selectors prefer roles and accessible names; ids are used only where the UI has no name.
 */
export class CinemapApp {
  readonly map: Locator;
  readonly posterSwitch: Locator;
  readonly search: Locator;
  readonly searchClear: Locator;
  readonly progressCount: Locator;
  readonly overlay: Locator;
  readonly dialog: Locator;
  readonly dialogTitle: Locator;
  readonly titleInput: Locator;
  readonly suggestions: Locator;
  readonly suggestionList: Locator;
  readonly saveButton: Locator;
  readonly surpriseButton: Locator;
  readonly warning: Locator;
  readonly capturedLine: Locator;
  readonly listBody: Locator;
  readonly listCount: Locator;
  readonly hoverCaption: Locator;
  readonly resetButton: Locator;
  readonly resetDialog: Locator;
  readonly resetOverlay: Locator;
  readonly welcomeOverlay: Locator;

  constructor(readonly page: Page) {
    this.map = page.locator('#map-svg');
    this.posterSwitch = page.getByRole('switch', { name: 'Posters' });
    this.search = page.getByRole('combobox', { name: 'Find a country' });
    this.searchClear = page.getByRole('button', { name: 'Clear search' });
    this.progressCount = page.locator('#progress-count');
    this.overlay = page.locator('#modal-overlay');
    this.dialog = page.locator('#modal-card');
    this.dialogTitle = page.locator('#modal-title');
    this.titleInput = page.getByRole('combobox', { name: 'Film title' });
    this.suggestions = page.getByRole('option');
    this.suggestionList = page.locator('#suggest-dropdown');
    this.saveButton = page.locator('form.edit-form button.save');
    this.surpriseButton = page.locator('#surprise-btn');
    this.warning = page.locator('#dup-warning');
    this.capturedLine = page.locator('#captured-line');
    this.listBody = page.locator('#list-body');
    this.listCount = page.locator('.list-count').first();
    this.hoverCaption = page.locator('#hover-name');
    this.resetButton = page.locator('#reset-btn');
    this.resetDialog = page.getByRole('alertdialog', { name: 'Reset your map?' });
    // Closed overlays fade out but stay in the page (inert), so "open" is the reliable state
    this.resetOverlay = page.locator('#reset-overlay');
    this.welcomeOverlay = page.locator('#welcome-overlay');
  }

  // ---- Opening the app ----

  /** Offline app with the welcome sheet skipped and optional saved picks. */
  async open(picks: Picks = {}) {
    await openApp(this.page, picks);
  }

  /** A first visit: nothing saved, so the welcome sheet shows. */
  async openFirstVisit() {
    await mockNetwork(this.page);
    await seedStorage(this.page, {}, { showWelcome: true });
    await this.page.goto('/');
    await expect(this.map).toBeVisible();
  }

  async reload() {
    await this.page.reload();
    await expect(this.map).toBeVisible();
  }

  async waitForFilmDatabase() {
    await waitForMovieDb(this.page);
  }

  // ---- Keyboard ----

  /**
   * Moves keyboard focus to the next control (previous with `back`). Safari, and Playwright's
   * WebKit on a Mac, skips buttons and links on a plain Tab by default; its keyboard users move
   * with Option+Tab, which reaches every control. Other browsers use Tab.
   */
  async tab({ back = false } = {}) {
    const webkit = this.page.context().browser()?.browserType().name() === 'webkit';
    await this.page.keyboard.press(`${back ? 'Shift+' : ''}${webkit ? 'Alt+' : ''}Tab`);
  }

  // ---- Map ----

  /** A country's clickable shape (the mainland for multi-part countries). */
  country(code: string) {
    return this.page.locator(`#map-svg #${code} path.mainland, #map-svg path#${code}`).first();
  }

  /** The element that carries the country's state classes (the group for multi-part ones). */
  countryElement(code: string) {
    return this.page.locator(`#map-svg [id="${code}"]`);
  }

  /** Centre of a country on screen, in CSS pixels, plus its drawn size. */
  async countryCenter(code: string) {
    return this.page.evaluate((c) => {
      const el = document.querySelector(`#map-svg [id="${c}"]`)!;
      const r = (el.querySelector('.mainland') || el).getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, size: Math.max(r.width, r.height) };
    }, code);
  }

  /** Current zoom (1 = whole world, 8 = maximum). */
  scale(): Promise<number> {
    return this.page.evaluate('currentScale()') as Promise<number>;
  }

  /** The map's current viewBox, in map units. */
  viewBox() {
    return this.page.evaluate('({ ...vb })') as Promise<{ x: number; y: number; w: number; h: number }>;
  }

  /** Waits for any animated zoom or pan to finish. */
  async mapSettled() {
    await expect.poll(() => this.page.evaluate('mapAnimFrame')).toBeNull();
  }

  zoomButton(name: 'Zoom in' | 'Zoom out' | 'Reset view') {
    return this.page.getByRole('button', { name, exact: true });
  }

  // ---- Country dialog ----

  /** Opens a country the way a person would without hunting on the map: search, then Enter. */
  async openCountry(name: string) {
    await this.search.fill(name);
    await this.search.press('Enter');
    await this.expectDialogFor(name);
  }

  async expectDialogFor(name: string) {
    await expect(this.overlay).toHaveClass(/\bopen\b/);
    await expect(this.dialogTitle).toHaveText(name);
  }

  async expectDialogClosed() {
    await expect(this.overlay).not.toHaveClass(/\bopen\b/);
  }

  async closeDialog() {
    await this.dialog.getByRole('button', { name: 'Close' }).click();
    await this.expectDialogClosed();
  }

  /** From the country view, opens the add-film form. */
  async startAddingFilm() {
    await this.dialog.getByRole('button', { name: /^(Add film|\+ Add another film)$/ }).click();
    await expect(this.titleInput).toBeFocused();
  }

  /** Opens a country, adds a film by title only, and waits for the country view to show it. */
  async addFilm(countryName: string, title: string) {
    await this.openCountry(countryName);
    await this.startAddingFilm();
    await this.titleInput.fill(title);
    await this.closeSuggestions();
    await this.saveButton.click();
    await expect(this.dialog.locator('.movie-row-title', { hasText: title })).toBeVisible();
  }

  /** Closes the suggestion list (Esc in the title field) so it can't cover the form's buttons. */
  async closeSuggestions() {
    if ((await this.titleInput.getAttribute('aria-expanded')) === 'true') {
      await this.titleInput.press('Escape');
      await expect(this.titleInput).toHaveAttribute('aria-expanded', 'false');
    }
  }

  /** Types into the title field and waits for the suggestions to arrive. */
  async typeTitle(title: string) {
    await this.titleInput.fill(title);
    await expect(this.suggestionList.locator('.suggest-status', { hasText: /^Searching/ })).toHaveCount(0, { timeout: 15_000 });
  }

  filmRow(title: string) {
    return this.dialog.locator('.movie-row').filter({ has: this.page.locator('.movie-row-title', { hasText: new RegExp(`^${escapeRegExp(title)}$`) }) });
  }

  // ---- List view ----

  async showList() {
    await this.page.getByRole('button', { name: 'List', exact: true }).click();
    await expect(this.listBody).toBeVisible();
  }

  async showMap() {
    await this.page.getByRole('button', { name: 'Map', exact: true }).click();
    await expect(this.map).toBeVisible();
  }

  tile(code: string) {
    return this.page.locator(`[data-fk="tile-${code}"]`);
  }

  // ---- Storage ----

  /** What the app saved for a country, straight from browser storage. */
  storedPick(code: string) {
    return this.page.evaluate((c) => {
      const raw = localStorage.getItem('movie:' + c);
      return raw ? JSON.parse(raw) : null;
    }, code);
  }
}

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
