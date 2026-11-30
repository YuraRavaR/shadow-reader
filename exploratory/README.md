# Exploratory testing on real sites

The Playwright specs in `tests/` run on three local fixtures with fake speech. This folder is for the other kind of
testing: the bookmarklet in real Chrome on live websites nobody wrote a fixture for. Use it before a release that
touches text extraction, playback or the panel, or when a user reports "it doesn't work on site X".

- [Sessions](#sessions) — one report per session
- [Open findings to re-check](#open-findings-to-re-check) — what was broken last time and how to see it
- [Sites](#sites) — the pages used, what each one is good for
- [Charters](#charters) — the checklist
- [How to run a session](#how-to-run-a-session)

## Sessions

| Date | Version | Report | Ticket |
|---|---|---|---|
| 2026-11-30 | 1.9.0 | [2026-11-30-v1.9.0.md](2026-11-30-v1.9.0.md) | [#21](https://github.com/YuraRavaR/shadow-reader/issues/21) |

## Open findings to re-check

Found in the 2026-11-30 session (v1.9.0). When one is fixed, re-check it on the site named here, update its
status, and add a fixture or spec so it stays fixed.

| # | Finding | Severity | Re-check on | How to see it | Status |
|---|---|---|---|---|---|
| 1 | Bookmarklet blocked by CSP on Wikipedia and MDN; the docs only name GitHub | major | any Wikipedia article, any MDN page | click the bookmark → the «Не вдалося завантажити…» alert. Wikipedia allows `*.jsdelivr.net` (a jsDelivr copy of the script loads there); MDN allows neither | open |
| 2 | Single-page-app navigation: the open panel keeps the old page and saves its index under the new path | major | react.dev | open a page, bookmark, → →, click a sidebar link; Space reads the old page; bookmark again → starts at sentence 4, not 1 | open |
| 3 | Wikipedia footnote markers split sentences and are spoken | major | Wikipedia | sentences end in `science.[`, the next starts `7] He…`; `[6]` is in the spoken text | open |
| 4 | Abbreviations and German ordinals split sentences | minor | Wikipedia, tagesschau.de | `Rev.` `St.` `Dr.` `c.` `p.`; `Seit 1.` / `Oktober bis…` | open |
| 5 | Non-article text is read: references, "Most viewed", photo credits, reader comments | minor | Wikipedia, The Guardian, pravda.com.ua | the last sentences of the list, or sentence ~1200 of a long Wikipedia article | open |
| 6 | «Спершу повільно» and the speed slider barely change macOS voices (Chrome's rate mapping) | major for 🐢 | any page, voices Zoe (Premium), Samantha, Daniel | 0.7 vs 0.9 is only +8–14% longer (Google US English: +30%); see the table in the report | open |
| 7 | Shortcuts don't work while a cookie-consent iframe has focus | minor | BBC, The Guardian (fresh profile) | bookmark → Space does nothing; `document.activeElement` is the consent `<iframe>` | open |
| 8 | «Диктант»: the field doesn't get focus after clicking a sentence or ← → | minor | any | «Диктант» → Esc → click a sentence → focus is on `<body>` | open |
| 9 | Site CSS leaks into the panel (label weight) | cosmetic | Fabulang (bold), tagesschau (350) | compare «Режим / Голос» labels with another site | open |
| 10 | «Диктант» pairs unrelated words as misspellings | cosmetic | any | type a completely different sentence → `sign → building` shown as typos | open |
| 11 | End of the text isn't signalled; → replays the last sentence | cosmetic | any | go to the last sentence: the hint still says «→ або Пробіл» | open |

Ideas that are not bugs (panel size, re-selecting text on the same page, uk→uk translation on Ukrainian pages,
the «English» deck in the prompt for German words, and others) are in the report's *Observations*.

## Sites

At least one page of each kind. Pages change — if a link is gone, take a similar article from the same site.
"Loader" is whether the bookmarklet can load there (the site's `Content-Security-Policy` `script-src`).

| Kind | Page | Loader | Good for checking |
|---|---|---|---|
| Fabulang (main use) | https://www.fabulang.com/en/en/stories/b1-just-be-confident | ✅ | dialogue and quotes, the story boundaries (title → quiz), all charters |
| Encyclopedia | https://en.wikipedia.org/wiki/Alan_Turing | ❌ blocked | footnotes `[n]`, abbreviations, references, infobox and tables, captions, very long page (1739 sentences) |
| News | https://www.bbc.com/news/articles/cmly52nyq0ldo | ✅ | consent iframe focus, captions, decimals |
| News | https://www.theguardian.com/world/2026/nov/30/sanchez-defeat-latest-stage-of-centre-left-vertiginous-fall-across-eu | ✅ | "Most viewed" in the article, photo credits, consent dialog |
| Blog | https://www.noahpinion.blog/p/why-rabbits-0d2 (Substack) | ✅ | clean prose, end of article, reading a selected fragment |
| Blog | https://thisiszone.medium.com/4-lessons-i-learned-at-the-bima-beyond-conference-2023-8308dbdac346 | ✅ | Medium article pages (medium.com's home page itself has a strict CSP) |
| Docs | https://developer.mozilla.org/en-US/docs/Web/API/Window/fetch | ❌ blocked | code blocks, inline code, headings |
| Docs + SPA | https://react.dev/learn/thinking-in-react | ✅ | client-side navigation, code blocks, dark theme, links inside sentences |
| Strict CSP | https://github.com/microsoft/playwright | ❌ by design | exactly one alert pointing to Tampermonkey |
| German | https://www.tagesschau.de/wirtschaft/verbraucher/inflation-november-erste-schaetzung-102.html | ✅ | `lang=de` voice, de→uk translation, ordinals `1. Oktober` |
| Ukrainian | https://www.pravda.com.ua/news/2026/11/30/8065412/ | ✅ | `lang=uk` voice (Lesya), uk→uk translation, comments |

Not yet covered: a page with **infinite scroll**, an **article inside an iframe**, a site with a **large sticky header**,
narrow windows, and the popup at the **left/top edge**.

## Charters

Every charter on at least one site; 1 and 7 on every site.

1. **Splitting & highlighting** — abbreviations (Mr., e.g., U.S.), numbers and decimals, quotes and dialogue, lists,
   headings, captions, links, code blocks, tables, footnotes. Clicking a sentence starts from it; the outline follows
   playback and scrolls into view above the panel.
2. **Playback** — Space, ← →, ⏮ ⏭, Stop, speed slider, voice select, auto-pause and its pause slider; the end of the
   article; reopening the panel; a second bookmark click on the same page.
3. **Modes** — «Без тексту» (blur, 👁 / V, translation hidden until reveal); «Диктант» (field focus, Enter/Enter, Tab,
   Esc, V gives up, diff colours); switching modes mid-playback.
4. **«Спершу повільно»** (🐢 / S) — 0.7 then the slider rate, ≤ 0.7 plays once, stop during the slow pass or the gap,
   with auto-pause and with each mode. Compare durations per voice (see finding 6).
5. **Translation popup & «Мої слова»** — a word (double-click), a phrase (drag), a whole sentence; 🔊; ➕ У список;
   📋 copy prompt (check the clipboard); popup near the panel and at page edges; scrolling closes it.
6. **Persistence & site CSS** — settings survive a reload (position, mode, speed, 🐢, words); fonts, z-index, dark
   themes, sticky headers and overlays over the panel or the popup.
7. **Robustness** — console errors, layout changed by the wrapping (document height before/after), the page's own
   keyboard shortcuts vs ours (Space, arrows, A, S, T, L, V), very long pages, iframes and focus.

## How to run a session

Real **headed** Chrome is needed: headless Chrome has no macOS voices.

```bash
npm install
exploratory/tools/chrome.sh &                       # Chrome with a throwaway profile, DevTools on :9333
node exploratory/tools/probe.cjs <url> <name> ['regex']   # open + bookmark + splitting summary, screenshot in exploratory/.out/
INJECT=1 node exploratory/tools/probe.cjs <url> <name>    # same on a CSP-blocked site, with the script injected
pkill -f remote-debugging-port=9333                 # when done
```

- `tools/sr.cjs` — helpers for your own short scripts: `bookmark(page)` runs the loader from `docs/index.html`
  (the live script from Pages, not the local build); `st(page)` returns the panel state; `utt(page)` returns every
  utterance given to the **real** speech engine with its voice, rate and start/end/error times; `shot(page, name)`.
  Tabs stay open between scripts, so you can explore step by step.
- Alerts are captured into `window.__dialogs` instead of being shown; a CSP block shows up there.
- `--mute-audio`: the engine still runs and reports start/end. Listen yourself for anything about how speech sounds.
- Clipboard reads need permission: `ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin })`.
- Screenshots go to `exploratory/.out/` (git-ignored).
- Write the report as `YYYY-MM-DD-vX.Y.Z.md` in this folder, add it to [Sessions](#sessions), and update the
  [findings table](#open-findings-to-re-check).
