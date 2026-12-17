# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

CINEMAP: a static, no-build web app where users pick a film for each country on a world map. Deployed via GitHub Pages from `main` (root). The entire app (HTML, CSS, inline SVG map, JS) lives in `index.html`. The other runtime assets are `favicon.png` and `movies.jsonl.gz`, a TMDB-derived database of about 250k films. There is no backend, no bundler, and no framework.

## Commands

```bash
npm install
npx playwright install chromium

npx http-server -p 4173 -s .               # serve locally (fetch of movies.jsonl.gz fails on file://)
npx playwright test                        # run all E2E tests (auto-starts http-server on :4173)
npx playwright test tests/<file>.spec.ts   # one file
npx playwright test -g "favourite"         # tests matching a title
npx playwright test --ui                   # interactive runner
```

`package.json` has no real `test` / `test:ui` scripts yet, even though the README mentions `npm test`. Use `npx playwright test` directly, as CI does (`.github/workflows/test.yml`, Node 22, Chromium only, 1 retry on CI, `--pass-with-no-tests` while the suite is being rewritten). There is no linter or type-check step.

## Architecture of `index.html`

The single `<script>` block at the bottom is organized into `/* ---- Section ---- */` banners. Key cross-cutting pieces:

- **Storage abstraction**: `storageSet/Get/Delete/ListKeys` prefer `window.storage` (the Claude artifact storage API) when present and fall back to `localStorage`. Always go through these helpers, not `localStorage` directly. Keys:
  - `movie:<iso2>` holds `{ movies: [{id,title,year,director,posterUrl}], favoriteId }`
  - `theme-pref`, `onboarding-seen`, `omdb-api-key`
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

## Tests

Playwright + TypeScript in `tests/`. The spec files were deleted to be rewritten; only `tests/helpers.ts` remains, and it is the entry point for new tests:
- `openApp(page, picks?)` mocks the network, skips onboarding, seeds `movie:*` keys, and waits for the map.
- `mockNetwork` aborts **all** non-localhost requests, then stubs TMDB images and the Wikipedia search/summary APIs with fixed data (`WIKI_DIRECTOR`). Tests must not depend on real external services.
- `country(page, code)` locates a clickable country path, handling multi-part countries.
- `acceptDialogs(page)` auto-accepts `confirm`/`alert` and records the messages.
- `waitForMovieDb(page)` starts the DB load and waits for it (`movieDbSize` is a top-level `let`, not a `window` property).

The real `movies.jsonl.gz` is served in tests, so local DB searches use actual data. For example, "La Haine" is an exact match tagged France only.

## Repo notes

- `.agents/skills/` and `.claude/skills/` hold third-party UI/animation skills (tracked in `skills-lock.json`). They are not app code.