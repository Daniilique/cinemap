# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

CINEMAP: a static, no-build web app where users pick a film for each country on a world map. Deployed via GitHub Pages from `main` (root). The entire app (HTML, CSS, inline SVG map, JS) lives in `index.html`. The other runtime assets are `favicon.png` and `movies.jsonl.gz`, a TMDB-derived database of about 250k films. There is no backend, no bundler, and no framework.

## Commands

```bash
npm install
npx playwright install chromium firefox webkit

npm start                                  # serve locally on :4173 (fetch of movies.jsonl.gz fails on file://)
npm test                                   # run all E2E tests (auto-starts http-server on :4173)
npm run test:watch                         # headed, slowed down (SLOWMO=600)
npm run test:ui                            # interactive runner
npm run typecheck                          # tsc --noEmit over tests/ and the config
npx playwright test tests/<file>.spec.ts   # one file
npx playwright test -g "TC-16"             # one test case (titles start with the TC id)
npx playwright test --grep @high           # by tag: priority (@high/@medium/@low) or area (@map, @add-film…)
npx playwright test --project=chromium     # one browser: chromium, firefox or webkit (all three by default)
```

Tests run one at a time (`workers: 1`) in three projects: Chromium, Firefox and WebKit. CI (`.github/workflows/test.yml`, Node 22, 1 retry) runs one job per browser in parallel (`npm test -- --project=<browser>`, `fail-fast: false`); the Chromium job also runs `npm run typecheck`. A failing job uploads its HTML report as `playwright-report-<browser>`. There is no linter.

## Architecture of `index.html`

The single `<script>` block at the bottom is organized into `/* ---- Section ---- */` banners. Key cross-cutting pieces:

- **Storage abstraction**: `storageSet/Get/Delete/ListKeys` prefer `window.storage` (the Claude artifact storage API) when present and fall back to `localStorage`. Always go through these helpers, not `localStorage` directly. Keys:
  - `movie:<iso2>` holds `{ movies: [{id,title,year,director,posterUrl}], favoriteId }`
  - `theme-pref`, `onboarding-seen`, `omdb-api-key`, `map-fill` (`color` or `posters`)
- **In-memory state**: `overrides[code]` mirrors stored picks. `removed[code]` makes deletes stick before the async write resolves. `normalizeCountryData()` migrates the legacy single-movie shape into `{movies, favoriteId}`, so any data read from storage or a JSON import should go through it.
- **Country codes**: lowercase ISO-3166 alpha-2, matching SVG element ids in the inline map (`#map-svg`). Multi-part countries (fr, us, no, ru…) are `<g id=code>` groups with a `path.mainland`. Names come from `COUNTRY_NAMES`. `_somaliland` is a non-ISO special case.
- **Search pipeline** (`searchFilmSuggestions`): `detectQueryLang()` picks a language from the query's script.
  1. If the language is `en` or `es` (accented Latin such as "Amélie" is detected as `es`) and the local DB is loaded (`movieDbSize > 0`), `searchLocalMovieDb()` runs (async: it queries the worker) (tiers: exact, then prefix, then substring; country-verified rows sorted first, but one slot is always kept for an exact title match). Each result is then enriched with a director (and a poster only if TMDB had none) from OMDb, falling back to Wikipedia.
  2. Otherwise, OMDb search runs if the user has set a key.
  3. Otherwise, Wikipedia search runs in the detected language edition (`FILM_WORD`, `looksLikeFilmPage`).
- **Local DB**: lives in a Web Worker so its download, gunzip (`DecompressionStream`), parse and queries never block the page. The worker source is assembled from this file's own functions with `Function#toString` (`movieDbWorkerSource()`), so `movieDbEngine()` may only use the helpers listed there. If a worker can't start, the same engine runs on the main thread. The page talks to it through `movieDbCall(op, ...args)` (ops: `load`, `search`, `randomFilm`). `scheduleMovieDatabase()` starts it on `requestIdleCallback`, `openModal()` starts it immediately, and with Data Saver or 2G only `openModal()` does. Search has to keep working while `movieDbSize` is 0. Row shape: `{tmdb_id, title, year, countries: [TMDB country names], poster_path}`. Country names are matched against `COUNTRY_NAMES` exactly (case/accent-insensitive) plus the `COUNTRY_ALIASES` table for TMDB/OMDb naming differences (`countryStringsMatch`, `countryFieldMatches`). Never go back to substring matching: it made Oman match Romania and Niger match Nigeria.
- **Posters**: selected posters are embedded as data URLs (`posterDataUrl`, downscaled to 185px-wide JPEG) so picks work offline and in the poster-wall canvas export. localStorage is ~5 MB, so save paths check `storageSet`'s return value and roll back on failure.
- **Imported data**: movie ids are interpolated into inline `onclick` handlers, so `normalizeCountryData()` only keeps ids matching `[A-Za-z0-9_-]` and coerces fields to strings. Poster URLs inside CSS `url()` go through `cssUrl()`.
- **Dialogs**: the country modal, About sheet and Reset confirmation are `.modal-overlay` divs that fade rather than leave the DOM. Open and close them only through `openDialog(id, focusTarget)`/`closeDialog(id)` (wrapped by `openModal`, `closeModal`, `openAbout`, `dismissWelcome`, `openResetConfirm`, `closeResetConfirm`). These keep closed overlays and the page behind an open one `inert`, move focus in, return it to the opener on close, and route Esc via `DIALOG_CLOSERS`. Modal content is replaced through `setModalContent()`; give re-rendered controls a stable `data-fk` so focus survives a re-render (list tiles use `tile-<code>`).
- **Keyboard and screen readers**: list tiles and film rows are `<button>`s named by their visible text (WCAG 2.5.3, so don't add an `aria-label` that differs from it). The map is one Tab stop with a roving `tabindex` (`setupMapKeyboard`): arrow keys move to the nearest country in that direction (`nearestCountryInDirection`), and Enter or Space opens it. `paintMap()` keeps each country's `aria-label` current. The film-title field is an ARIA combobox: show or hide the dropdown only via `setSuggestOpen()`, and announce status via `announceSuggest()`. Buttons inside the edit form need `type="button"`, or they submit (and save) the form.
- **Map zoom/pan**: done by manipulating the SVG `viewBox`, not CSS transforms. `WORLD` is the map's extent; `BASE_VB` is the starting view fitted to the element's aspect ratio (`fitMapToElement`, re-run on resize), scale 1–8. Button/search/reset zooms tween via `animateViewBoxTo`; wheel/pan/pinch call `cancelMapAnimation()` first. On touch, a tap on or near a country drawn smaller than `TINY_COUNTRY_PX` zooms in around the finger first (`tapZoomFactor`), and the next tap opens it; mouse clicks and keyboard always open directly. `zoomToCountry` frames a multi-part country's `.mainland`.
- **Poster mode**: the "Posters" switch (`togglePosterFill`, stored as `map-fill`) fills each picked country that has a poster with an SVG `<pattern>` (`paintPosterFills`, run from `paintMap`). Patterns live in a separate hidden `<svg id="poster-defs-svg">`, never inside `#map-svg`, so code that walks `#map-svg [id]` only ever sees countries. Each pattern uses `userSpaceOnUse` over the country's (mainland's) bbox, so it zooms and pans with the map; its `<image>` is placed at 0,0 because pattern content is relative to the tile.

## Tests

Playwright + TypeScript in `tests/`. `tests/test-cases.csv` is the test plan (also imported into Jira as KAN-4…KAN-64, i.e. TC-n = KAN-(n+3)); every spec test is one of its cases:
- Title starts with the case id and passes `tc('TC-xx')` (from `support/fixtures`), which adds the area/priority tags and the test-case and Jira annotations from the CSV. `traceability.spec.ts` fails if a case has no test or a title and its `tc()` id disagree. When a case's wording changes, edit the CSV too (and tell the user, since Jira holds a copy).
- Import `test`, `expect` and `tc` from `./support/fixtures`. Its `app` fixture is the page object (`support/cinemap.ts`): prefer its locators (roles and accessible names) and actions (`open`, `openCountry`, `startAddingFilm`, `typeTitle`, `closeSuggestions`, `storedPick`…) over raw selectors. The fixture also fails any test whose page throws an uncaught error.
- Wrap each user-visible step in `test.step()`, named in the CSV's words.
- Closed dialogs stay in the DOM (faded, `inert`), so check the overlay's `open` class, not `toBeHidden()`.
- Close the suggestion list (`closeSuggestions()`) before clicking form buttons, or it can cover them.
- A known app bug gets `test.fail(true, reason)` with the fix in a comment, not a weakened assertion. A bug in one browser gets `test.fail(browserName === '…', reason)`.
- Anything using CDP (`newCDPSession`) is Chromium-only: `test.skip(browserName !== 'chromium', reason)`.
- Move focus with `app.tab()`, not `keyboard.press('Tab')`: it presses Alt+Tab in WebKit, whose plain Tab skips buttons. Open a dialog by keyboard (`focus()` then Enter) when the test checks where focus returns, since WebKit doesn't focus a button on click.

`tests/helpers.ts` holds the low-level setup the page object uses:
- `openApp(page, picks?)` mocks the network, skips onboarding, seeds `movie:*` keys once per tab (reloads keep the app's own data), and waits for the map.
- `mockNetwork` aborts **all** non-localhost requests, then stubs TMDB images (serving `favicon.png`) and the Wikipedia search/summary APIs with fixed data (`WIKI_DIRECTOR`). Tests must not depend on real external services.
- `country(page, code)` locates a clickable country path, handling multi-part countries.
- `acceptDialogs(page)` auto-accepts `confirm`/`alert` and records the messages.
- `waitForMovieDb(page)` starts the DB load and waits for it (`movieDbSize` is a top-level `let`, not a `window` property; read such globals with `page.evaluate('name')`).

The real `movies.jsonl.gz` is served in tests, so local DB searches use actual data. For example, "La Haine" is an exact match tagged France only.

## Repo notes

- `.agents/skills/` and `.claude/skills/` hold third-party UI/animation skills (tracked in `skills-lock.json`). They are not app code.