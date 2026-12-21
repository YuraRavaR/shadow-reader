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
| 2026-11-30 | 1.9.0 | [2026-11-30-v1.9.0-survey.md](2026-11-30-v1.9.0-survey.md) — 51 pages, script injected, ranked list of improvements | – |

## Open findings to re-check

Found in the 2026-11-30 sessions (v1.9.0): 1–11 in the [first one](2026-11-30-v1.9.0.md), 12–23 in the
[survey](2026-11-30-v1.9.0-survey.md#bugs), which also re-checked 1–11 (the status says where). When one is fixed, re-check it on the site named here, update its
status, and add a fixture or spec so it stays fixed.

| # | Finding | Severity | Re-check on | How to see it | Status |
|---|---|---|---|---|---|
| 1 | Bookmarklet blocked by CSP on Wikipedia and MDN; the docs only name GitHub | major | any Wikipedia article, any MDN page | click the bookmark → the «Не вдалося завантажити…» alert. Wikipedia allows `*.jsdelivr.net` (a jsDelivr copy of the script loads there); MDN allows neither | open — survey: blocked on 9 of 48 pages (Wikipedia en/de/uk/simple, MDN, Microsoft Learn, GitHub, Hacker News, Standard Ebooks); a loader pointed at jsDelivr opens the panel on Wikipedia (checked), MDN blocks it too |
| 2 | Single-page-app navigation: the open panel keeps the old page and saves its index under the new path | major | react.dev | open a page, bookmark, → →, click a sidebar link; Space reads the old page; bookmark again → starts at sentence 4, not 1 | **fixed** in v1.13.0 (#43) — re-checked 2026-12-21 on react.dev and playwright.dev: the new page is read from its sentence 1 |
| 3 | Wikipedia footnote markers split sentences and are spoken | major | Wikipedia | sentences end in `science.[`, the next starts `7] He…`; `[6]` is in the spoken text | **fixed** in v1.13.0 (#42) — re-checked 2026-12-21 on en and de Wikipedia. Left: a page number after a marker (`[154]: 72` on *Alan Turing*) is still in the spoken text |
| 4 | Abbreviations and German ordinals split sentences | minor | Wikipedia, tagesschau.de | `Rev.` `St.` `Dr.` `c.` `p.`; `Seit 1.` / `Oktober bis…` | partly fixed in v1.13.0 (#41): English titles, initials and numbered headings — re-checked 2026-12-21 on en Wikipedia. Left: German `Nr.` and ordinals still split (de.wikipedia) |
| 5 | Non-article text is read: references, "Most viewed", photo credits, reader comments | minor | Wikipedia, The Guardian, pravda.com.ua | the last sentences of the list, or sentence ~1200 of a long Wikipedia article | partly fixed in v1.13.0 (#44): captions, reference lists, "Most viewed" — re-checked 2026-12-21. Left: lists of other stories at the end of VOA Learning English, gallery captions on en Wikipedia |
| 6 | «Спершу повільно» and the speed slider barely change macOS voices (Chrome's rate mapping) | major for 🐢 | any page, voices Zoe (Premium), Samantha, Daniel | 0.7 vs 0.9 is only +8–14% longer (Google US English: +30%); see the table in the report | open — survey: unchanged, 0.7 vs 0.9 = +13% Zoe, +9% Samantha, +7% Daniel; Google US English +30%, Google Deutsch +31% |
| 7 | Shortcuts don't work while a cookie-consent iframe has focus | minor | BBC, The Guardian (fresh profile) | bookmark → Space does nothing; `document.activeElement` is the consent `<iframe>` | open — survey: 7 pages (Sourcepoint on BBC, Guardian ×2, Atlantic, Spiegel; NYT's sign-in iframe; Aeon's `<input>`, #19) |
| 8 | «Диктант»: the field doesn't get focus after clicking a sentence or ← → | minor | any | «Диктант» → Esc → click a sentence → focus is on `<body>` | open — survey: on all 7 charter sites |
| 9 | Site CSS leaks into the panel (label weight) | cosmetic | Fabulang (bold), tagesschau (350) | compare «Режим / Голос» labels with another site | open — survey: Fabulang 700, Ghost 700, News in Levels 700, GitHub 600; the panel is 788 px wide instead of 760 on Python docs (no `box-sizing` on the panel) |
| 10 | «Диктант» pairs unrelated words as misspellings | cosmetic | any | type a completely different sentence → `sign → building` shown as typos | open — not re-checked in the survey |
| 11 | End of the text isn't signalled; → replays the last sentence | cosmetic | any | go to the last sentence: the hint still says «→ або Пробіл» | **fixed** in v1.13.0 (#46) — re-checked 2026-12-21 on Fabulang and Python docs: «Кінець тексту» |
| 12 | No text found on pages without `<p>` (layout tables, `<br><br>` paragraphs) | major | paulgraham.com, Hacker News | open an essay / a comment page → «Текст не знайдено» | **fixed** in #60 — re-checked 2026-12-21, the built script injected into both pages with Playwright's Chromium: paulgraham.com/greatwork.html is read from "July 2023" to the thanks (788 sentences), Hacker News item 8863 is read as its comments only (287), without headers, menu and footer. Left: a footnote marker after a space or a line break on paulgraham.com (`[1]`) is a sentence of its own |
| 13 | Crash on XHTML pages: `innerHTML` with invalid XML, no panel | major | Standard Ebooks (any chapter) | inject the script → `SyntaxError: … invalid XML` | open |
| 14 | The wrong block is chosen as the article | major | Breaking News English, Reuters, The New Yorker (logged out) | the gap-fill exercise; summary + author bio (paragraphs are `<div>`s); teasers | open |
| 15 | A cookie dialog's text is read as the article | minor | Reuters, Reddit (fresh profile) | open before answering the dialog → the dialog's sentences | open |
| 16 | Words glued together across `<br>` and inline blocks | major on transcripts | BBC Learning English 6 Minute English | `PhilYou know what?`, `disruptiondisturbance…` | **fixed** in #60 for line breaks — re-checked 2026-12-21, the built script injected into ep-261126 with Playwright's Chromium: `Phil You know what?`, `disruption disturbance that interrupts…`, no glued words among its speakers and vocabulary. Inline blocks without a line break weren't changed |
| 17 | The headline isn't read when the `h1` is outside the chosen container | minor | AP, CNN, Le Monde, WordPress (ma.tt) | sentence 1 is the first paragraph or a caption | open |
| 18 | Anchor ads cover the panel; the panel covers the page's consent buttons | major where it happens | Breaking News English, pravda.com.ua; Britannica | the panel's lower half is under `iframe#aswift_N`; «Accept All» under the panel | open |
| 19 | A focused page `<input>` swallows every shortcut, silently | major on that site | Aeon; Python docs after `/` | open → Space/V/A do nothing; `activeElement` is the page's input | open |
| 20 | Content loaded after opening (infinite scroll) is never read, not even after opening again | minor | dev.to home | scroll to the bottom 4×, open again → still 33 sentences | open |
| 21 | Translation blocked by `connect-src` where the bookmarklet loads | minor | Reddit | double-click → «Не вдалося перекласти (Failed to fetch)» | open |
| 22 | Page furniture read as sentences (tab labels, `¶`, edit links, sidebar labels) | cosmetic | Playwright docs, Python docs, uk.wikipedia, Britannica | `npm` / `yarn` / `pnpm`; `…Python¶`; `[ред. \| ред. код]` | open |
| 23 | Text inside an iframe isn't found | minor | w3schools Tryit | open → «Текст не знайдено»; clicks and Space inside the frame do nothing | open |

Ideas that are not bugs (panel size, re-selecting text on the same page, uk→uk translation on Ukrainian pages,
the «English» deck in the prompt for German words, and others) are in the report's *Observations*.

## Sites

At least one page of each kind. Pages change — if a link is gone, take a similar article from the same site.
"Loader" is whether the bookmarklet can load there (the site's `Content-Security-Policy` `script-src`, confirmed in the
page; `'strict-dynamic'` pages such as BBC and Reddit do load it). "v1.9.0" is the verdict from the
[survey](2026-11-30-v1.9.0-survey.md#every-site) (✅ works well, ⚠️ usable with problems, ❌ doesn't work) or, for the
first session's pages, from [that report](2026-11-30-v1.9.0.md). The survey's full list is
[`tools/sites-2026-11-30.json`](tools/sites-2026-11-30.json).

| Kind | Page | Loader | v1.9.0 | Good for checking |
|---|---|---|---|---|
| Fabulang (main use) | https://www.fabulang.com/en/en/stories/b1-just-be-confident | ✅ | ✅ | dialogue and quotes, the story boundaries (title → quiz), all charters |
| Fabulang | https://www.fabulang.com/en/en/stories/a1-camping-trip, …/c1-forgetting-myself | ✅ | ✅ | short and long sentences at other levels |
| Fabulang (German) | https://www.fabulang.com/en/de/stories/b1-statue-taenzer | ✅ | ⚠️ | the language from the URL (Google Deutsch); the English instructions above the story (#22) |
| Learning English | https://learningenglish.voanews.com/a/wilbur-and-orville-wright-the-first-airplane/7998765.html | ✅ | ⚠️ | glossary `word – n. …`, photo credits, "Related" at the end |
| Learning English | https://www.bbc.co.uk/learningenglish/english/features/6-minute-english_2026/ep-261126 | ✅ | ⚠️ | transcript speaker labels glued across `<br>` (#16), no `<main>` |
| Learning English | https://www.newsinlevels.com/products/more-cyberattacks-in-europe-and-the-us-level-2/ | ✅ | ⚠️ | exercises and comments after the text, Google consent overlay |
| Learning English | https://breakingnewsenglish.com/2611/261130-kate-middleton-cancer.html | ✅ | ❌ | the wrong block (gap-fill) is chosen (#14); an anchor ad covers the panel (#18) |
| Encyclopedia | https://en.wikipedia.org/wiki/Alan_Turing | ❌ | ⚠️ | footnotes `[n]`, abbreviations, references, infobox and tables, captions, very long page (1739 sentences) |
| Encyclopedia | https://en.wikipedia.org/wiki/Honey_bee, https://de.wikipedia.org/wiki/Honigbienen, https://uk.wikipedia.org/wiki/Бджола_медоносна, https://simple.wikipedia.org/wiki/Honey_bee | ❌ | ⚠️ | the same in four wikis: `vgl.` `Nr.` `S.` (de), `[ред. \| ред. код]` and uk→uk translation (uk) |
| Encyclopedia | https://www.britannica.com/place/Ring-of-Fire | ✅ | ⚠️ | sidebar labels read, title and summary missed, the panel over the consent dialog |
| News | https://www.bbc.com/news/articles/cmly52nyq0ldo, https://www.bbc.co.uk/news/articles/c9kgmz28x484o | ✅ | ✅ | consent iframe focus (finding 7), captions, decimals |
| News | https://www.theguardian.com/world/2026/nov/30/machado-issues-come-home-and-help-plea-to-venezuelas-8m-expatriates | ✅ | ⚠️ | "Most viewed" in the article, photo credits, consent dialog locks scrolling, a 408 px bottom bar |
| News | https://www.reuters.com/world/europe/spains-conservatives-win-election-far-right-surge-reverberates-across-europe-2026-11-30/ | ✅ | ❌ | paragraphs are `<div>`s (#14); the cookie banner read as text (#15) |
| News | https://apnews.com/article/spain-election-pedro-sanchez-immigration-a28f1964d1f2be3d8231b1cec95be3b3 | ✅ | ⚠️ | headline missed, carousel captions first, `Mr.`, OneTrust dialog |
| News | https://www.npr.org/2026/11/30/nx-s1-6045928/senate-majority-leader-chuck-schumer-chris-van-hollen | ✅ | ⚠️ | `Sen.` / `Rep.` splits, "hide caption" credits |
| News | https://www.aljazeera.com/news/2026/11/30/bolivia-deploys-army-nationwide-amid-strike-over-diesel-price-hike, https://edition.cnn.com/2026/11/30/americas/mexico-earthquake-chiapas-intl | ✅ | ⚠️ / ✅ | button labels read (Al Jazeera); accepting cookies reloads the page (CNN) |
| News (paywall) | https://www.nytimes.com/2026/11/30/world/middleeast/beyond-resilience-beirut-lebanon.html | ✅ | – | a 403 bot wall for automated Chrome; try by hand |
| Long read | https://www.theatlantic.com/health/2026/11/salmon-worm-parasite-allergic-reaction/689585/ | ✅ | ✅ | metered article, consent iframe focus |
| Long read | https://aeon.co/essays/reading-schopenhauers-the-world-as-will-and-representation | ✅ | ⚠️ | a page `<input>` holds the focus (#19); long clean essay (214 sentences) |
| Long read | https://www.newyorker.com/culture/the-weekend-essay/your-mouth-is-a-disaster | ✅ | ❌ | logged out the body isn't on the page; teasers are read (#14) |
| Blog | https://www.noahpinion.blog/p/why-rabbits-0d2, https://www.slowboring.com/p/you-can-just-say-true-things (Substack) | ✅ | ✅ | clean prose, end of article, a paywall line at the end |
| Blog | https://thisiszone.medium.com/4-lessons-i-learned-at-the-bima-beyond-conference-2023-8308dbdac346, https://medium.com/@raduzaharia/on-data-structures-lists-3dc856be1c9a | ✅ | ✅ | Medium article pages (medium.com's home page has a strict CSP); the sign-up modal |
| Blog | https://dev.to/larkandlever/shipping-an-offline-pwa-as-a-native-windows-desktop-app-with-net-8-webview2-zero-local-port-42b7 | ✅ | ⚠️ | `.NET` split, numbered headings |
| Blog | https://blog.mostafade.com/the-apt-lock-that-broke-our-auto-scaling (Hashnode), https://ghost.org/resources/grasping-your-growth/ (Ghost) | ✅ | ✅ | clean; Ghost leaks label weight (finding 9) |
| Blog | https://ma.tt/2026/11/on-my-back/ (WordPress) | ✅ | ⚠️ | post title missed, "Related" and the next posts read |
| Personal HTML | https://paulgraham.com/greatwork.html | ✅ | ❌ | no `<p>`, a layout table and `<br><br>`: «Текст не знайдено» (#12) |
| Docs | https://developer.mozilla.org/en-US/docs/Web/API/Window/fetch | ❌ | ⚠️ | code blocks, inline code, headings; `connect-src` blocks translation when injected |
| Docs + SPA | https://react.dev/learn/thinking-in-react, https://playwright.dev/docs/intro | ✅ | ✅ / ⚠️ | client-side navigation (finding 2), code blocks, dark theme, tab labels (Playwright) |
| Docs | https://docs.python.org/3/tutorial/introduction.html, https://requests.readthedocs.io/en/latest/user/quickstart/ | ✅ | ✅ | `¶` heading links, `e.g.`, the site's `/` shortcut takes focus (Python) |
| Docs | https://learn.microsoft.com/en-us/windows/wsl/about | ❌ | ✅ | clean; CSP-blocked loader |
| Strict CSP | https://github.com/microsoft/playwright | ❌ by design | ⚠️ | exactly one alert pointing to Tampermonkey; injected, `connect-src` blocks translation |
| Forum | https://news.ycombinator.com/item?id=50701252 | ❌ | ❌ | comments in tables, no `<p>`: «Текст не знайдено» (#12) |
| Forum | https://www.reddit.com/r/languagelearning/, a Stack Overflow question | ✅ / ❌ | ❌ / – | Reddit: the cookie dialog read, threads behind a bot check; Stack Overflow: a 403 bot check |
| Fiction | https://www.gutenberg.org/cache/epub/1952/pg1952-images.html | ✅ | – | HTML book, very long page; down for maintenance (503) during the survey |
| Fiction | https://standardebooks.org/ebooks/arthur-conan-doyle/sir-nigel/text/chapter-1 | ❌ | ❌ | XHTML: the panel crashes (#13) |
| German | https://www.tagesschau.de/wirtschaft/verbraucher/inflation-november-erste-schaetzung-102.html | ✅ | ⚠️ | `lang=de` voice, de→uk translation, ordinals `1. Oktober` |
| German | https://www.spiegel.de/ausland/myanmar-schulbus-stuerzt-in-eine-schlucht-mindestens-24-tote-a-70c1cb50-5f6e-4df9-9807-1b721a29526b, https://www.dw.com/de/hiv-in-afrika-machen-us-kürzungen-jahrzehnte-des-fortschritts-zunichte/a-80074366 | ✅ | ⚠️ / ✅ | pay-or-accept consent iframe (Spiegel); `1.` / `Dezember` splits, 🐢 with Google Deutsch (DW) |
| French, Spanish | https://www.lemonde.fr/international/article/2026/11/30/en-espagne-pedro-sanchez-l-eternel-combattant-se-retire-de-la-vie-politique_6816670_3210.html, https://elpais.com/espana/elecciones-generales/2026-11-30/sanchez-dimite-como-secretario-general-del-psoe-tras-la-derrota-electoral-del-29-n.html | ✅ | ⚠️ / ✅ | Google français / español; paywall lines (Le Monde); tall sticky header (El País) |
| Ukrainian | https://www.pravda.com.ua/news/2026/11/30/8065412/, https://suspilne.media/1459571-zelenskij-anonsuvav-programu-marsrutiv-dla-sum-hersona-pavlograda-kieva-ta-insih-mist/ | ✅ | ⚠️ / ✅ | `lang=uk` voice (Lesya), uk→uk translation, comments and an anchor ad (pravda) |
| Infinite scroll | https://dev.to/ | ✅ | ⚠️ | posts loaded on scroll are never read (#20) |
| Live blog | https://www.theguardian.com/world/live/2026/nov/30/spain-conservative-far-right-alberto-nunez-feijoo-vox-pedro-sanchez-europe-latest-news | ✅ | ⚠️ | timestamps and `in Madrid` bylines, pinned post, captions |
| Iframe | https://www.w3schools.com/html/tryit.asp?filename=tryhtml_paragraphs2 | ✅ | ❌ | the text is in a same-origin `iframe`: «Текст не знайдено» (#23) |

Not yet covered: a **Reddit thread**, **Stack Overflow** and **NYT** (bot checks for automated Chrome: try by hand),
**Tampermonkey** itself, and **hearing** the audio.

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

For a survey of many sites, inject the live script instead of clicking the bookmark (the page's CSP can't block it,
so text detection and playback can be checked everywhere), and record separately whether the bookmarklet would load:

```bash
node exploratory/tools/batch.cjs exploratory/tools/sites-2026-11-30.json [id ...]   # quick check, one JSON per site in .out/
CONSENT_FIRST=1 node exploratory/tools/batch.cjs <sites.json> <id ...>                # same, cookie dialog dismissed first
node exploratory/tools/batch-summary.cjs exploratory/tools/sites-2026-11-30.json      # one line per site (CONSENT_FIRST=1 for those runs)
node exploratory/tools/deep.cjs <charters|edges|spa|infinite|iframe|sticky|long|rates> <url> <name> [arg]
node exploratory/tools/loader-check.cjs <bookmarklet|jsdelivr|select> <url> [css]   # the real loader; reading a selection
```

- `tools/batch.cjs` — per site, one page load: CSP header and an in-page probe (would the bookmarklet load from
  github.io or jsDelivr? would translation be allowed?), Space before touching the cookie dialog, then the dialog
  dismissed, Space / → / a click / → from the top, the highlight's visibility, a double-click translation,
  «Без тексту», text found vs left out vs extra, splitting suspects, layout before/after, panel CSS, errors.
- `tools/deep.cjs` — one scenario per run: the charters (shortcuts vs the site's, modes, 🐢 timings, «Мої слова» and
  the clipboard, end of text, popup edges, a 1024 px window, persistence across a reload), SPA navigation, infinite
  scroll, an iframe, a sticky header, a very long page, voice rates.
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
