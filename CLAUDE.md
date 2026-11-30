# Shadow Reader

A language-shadowing app that runs on any web page: one dependency-free script, shipped as a Tampermonkey userscript and as a bookmarklet. README.md has the features and shortcuts; RELEASING.md has the release steps.

## Who uses it, and how

The maintainer is the only user. They run it in **Chrome through the bookmarklet**, so design every feature for that path:

- Storage is the page's `localStorage`, per site (`GM_*` exists only in the userscript, behind the `GM_OK` check).
- The page's CSP applies; network calls go only to the translation APIs already in use.
- Free and serverless: no paid services, no API keys.

## Source and generated files

- `src/shadow-reader.js` is the whole app. `dist/shadow-reader.user.js`, `docs/shadow-reader.js` and `docs/index.html` are **generated** by `npm run build`: change `src/` (or `src/install.template.html`, `CHANGELOG.md`), rebuild, and commit the rebuilt files in the same commit. CI fails when they are stale.
- The Pages script (`docs/shadow-reader.js`) is the source with every line trimmed and every line starting with `//` dropped. Keep multi-line strings and template literals safe from that: no content line that begins with `//`, no meaningful leading whitespace.
- Keep the `/*LAUNCHER*/false` marker; the build swaps it to `true` for the userscript.
- The `flr` prefix (element ids, CSS classes, `flr-*` storage keys, `window.__flr`) is permanent: users' saved words and settings live under those keys. New ids and keys get the same prefix.
- The app runs inside foreign pages: everything lives in the IIFE, the only global is `window.__flr`, and styles are scoped to `#flr-*` / `.flr-*`.
- Every letter shortcut also matches its key on the Ukrainian layout (`s`/`S`/`і`/`І`); see `onKey`.

## Language

UI strings are Ukrainian, with mode and button names in «guillemets» («Без тексту», «Диктант»). Code, comments, README, CHANGELOG, commit messages and PR descriptions are English.

## Tests

- `npm test` builds, then runs Playwright (Chromium). The specs load the **built** files, so after editing `src/` run `npm run build` before running one spec: `npx playwright test tests/<name>.spec.ts`.
- Use the `reader` fixture from `tests/helpers/fixtures.ts`. It serves pages from `tests/fixtures/` via `page.route` (no network) and fakes `speechSynthesis` (logs every utterance as text, voice, rate; each "finishes" after 200 ms) and the translation APIs. The `pageErrors` fixture fails a test on any uncaught page error.
- A new feature gets its own spec file covering the issue's acceptance criteria.

## Workflow

- Work comes from GitHub issues; `ready-for-agent` marks an issue whose body is the spec. Branch `feat/<slug>` from `main`, open a PR that says `Closes #N`.
- A feature PR contains: `src/`, rebuilt files, tests, and README (the features list and, for a new key, the shortcuts table). It leaves the version alone.
- The version bump, `CHANGELOG.md` section and ROADMAP.md tick go in a separate `release/vX.Y.Z` PR; follow RELEASING.md. The version lives in `src/shadow-reader.js` (`VERSION`), `package.json` and `package-lock.json`.
- Commit subject: the user-facing change in one line. Body: the behaviour in plain words, then a `Tests:` paragraph.
