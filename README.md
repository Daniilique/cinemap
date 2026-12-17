# 🗺️ CINEMAP

[![tests](https://github.com/Daniilique/cinemap/actions/workflows/test.yml/badge.svg)](https://github.com/Daniilique/cinemap/actions/workflows/test.yml)

**A film for every country in the world.**

Think of those scratch-off travel maps people use to mark every country they've visited — this is that, but for movies. Pick one film to represent each country, add as many as you want, star your favorite to show it on the map, and fill in your own personal map of world cinema.

**[→ Live site](https://daniilique.github.io/cinemap/)**

![CINEMAP preview](og-image.png)

## Features

- 🌍 **Interactive world map** — zoom, pan, and click any country to add a film
- ⚡ **Instant, verified search** — a bundled local database of ~250,000 films (via TMDB) makes search work offline and instantly, and since it includes each film's real production countries, results show whether a match is actually confirmed for that country — not just a title-text guess
- 🎲 **Surprise me** — don't have a film in mind? Get a random, genuinely verified pick for the selected country
- ✍️ **Add anything custom** — can't find something in search (obscure, personal, or fan-made)? Add it manually with your own title, year, director, and poster link
- ⭐ **Multiple films per country** — add as many as you want, star one as your favorite to show on the map and list
- 🎬 **Two views** — the world map, or a tile grid showing every pick at a glance: poster, title, year and director on each tile
- ☀️🌙 **Light and Noir themes**
- 🖼️ **Poster wall export** — download a composite image of everything you've picked, with country name and flag on each tile
- ⬇️⬆️ **Backup/restore** — export and import your picks as a JSON file
- 🌐 **Multi-language search** — type in Russian, Japanese, Spanish, or one of eight Indian scripts (Hindi, Bengali, Tamil, Telugu, and more) and it automatically searches the matching Wikipedia edition

## How it works

The app itself is a single self-contained HTML file plus one data file — no backend, no build step.

- **The local film database** (`movies.jsonl.gz`) downloads in the background once the page is idle, and is decompressed and searched in a Web Worker so the page never stalls. It's what makes search instant and lets country matches be genuinely verified rather than guessed.
- **Your picks are stored locally in your browser** (`localStorage`), not on a server. They're yours, and they stay on your device unless you export them.
- **Posters/directors for anything outside the local database** — or as a fallback — come from Wikipedia (no key needed) or OMDb (optional free key, unlocks real IMDb-sourced data). This part needs an internet connection.

## Running it yourself

Nothing to install to use the app. Either:

- Serve the folder with any static server (e.g. `npm start`, which serves it at http://localhost:4173) and open it in your browser — the film database is loaded with `fetch`, which most browsers block on `file://` pages, or
- Fork this repo and enable GitHub Pages (Settings → Pages → Deploy from a branch → `main` → `/root`) to host your own copy

## Testing

End-to-end tests are written with [Playwright](https://playwright.dev/) and TypeScript, and run automatically on every push and pull request via GitHub Actions, with one job per browser running side by side. If a job fails, its HTML report is attached to the run as `playwright-report-<browser>`.

```bash
npm install
npx playwright install chromium firefox webkit
npm test                 # all 60 test cases in Chromium, Firefox and WebKit, headless, one at a time
npm run test:watch       # the same in a visible browser, slowed down so you can follow it
npm run test:ui          # Playwright UI: pick tests, step through them, time-travel the DOM
npm run test:report      # open the HTML report of the last run
npm run typecheck        # type-check the tests
npx playwright test --grep @high      # only High-priority cases
npx playwright test --grep @add-film  # one area (map, search, list, add-film, surprise, ...)
npx playwright test -g "TC-16"        # one test case
npx playwright test --project=webkit  # one browser (chromium, firefox or webkit)
```

Playwright starts a local static server for the app automatically (see `playwright.config.ts`). Tests run one at a time (a single worker), fully offline: every request outside localhost is blocked, and the services the app uses (TMDB images, Wikipedia) are mocked. The real `movies.jsonl.gz` is served, so film searches use actual data.

Each case runs in three browser engines: Chromium (Chrome, Edge), Firefox, and WebKit (Safari, and every browser on an iPhone). Two cases need the Chrome DevTools Protocol (multi-finger touch, CPU slowdown and heap size) and are skipped outside Chromium. Keyboard tests press Option+Tab in WebKit, because Safari's plain Tab skips buttons unless the user turns on "Press Tab to highlight each item".

Every test is one case from `tests/test-cases.csv`, the test plan that is also imported into Jira. Its title starts with the case id (`TC-16 Add a film by typing a title`), and it is tagged with the case's area and priority and annotated with its Jira key, so the HTML report shows which case each result belongs to. `tests/traceability.spec.ts` fails if a case has no test. A known bug is marked with `test.fail()` and the reason: that test passes while the bug is there and flags itself once it is fixed.

## Project structure

```
├── index.html                  # the whole app (HTML, CSS, JS)
├── favicon.png
├── movies.jsonl.gz             # bundled TMDB-derived film database (~250k films)
├── tests/
│   ├── *.spec.ts               # one file per area (map, search, add-film, a11y, ...)
│   ├── support/cinemap.ts      # page object: what a person sees and does in the app
│   ├── support/fixtures.ts     # `test` with the page object, fails on uncaught page errors
│   ├── support/cases.ts        # reads test-cases.csv: tags and Jira keys for each test
│   ├── helpers.ts              # network mocks, seeded picks, waiting for the film database
│   └── test-cases.csv          # test plan, importable into Jira
├── playwright.config.ts
└── .github/workflows/test.yml  # CI: runs tests on push / PR
```

## Credits & licensing

- World map: [flekschas/simple-world-map](https://github.com/flekschas/simple-world-map), CC BY-SA 3.0
- Film search database: [TMDB](https://www.themoviedb.org/) — this product uses the TMDB API but is not endorsed or certified by TMDB
- Additional film data & posters: [Wikipedia](https://www.wikipedia.org/) and [OMDb API](https://www.omdbapi.com/) (OMDb/IMDb data is for personal, non-commercial use)

## Support this project

If you like it, there's a small donation link in the About sheet (the ⓘ button). No pressure — just there if you want to.