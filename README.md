# 🎧 Shadow Reader

[![tests](https://github.com/YuraRavaR/shadow-reader/actions/workflows/tests.yml/badge.svg)](https://github.com/YuraRavaR/shadow-reader/actions/workflows/tests.yml)

Practice a foreign language by **shadowing** any web page: listen to the text one sentence at a time,
repeat it out loud, record yourself and compare. Translate words into Ukrainian (Ukrainian ones into English) with a double-click and
collect them into a list you can paste into an AI chat to turn into Anki cards.

Built for [Fabulang](https://www.fabulang.com) graded stories, works on any article, blog or documentation page.

![Shadow Reader on a blog post](docs/screenshot.png)

## Features

- **Sentence by sentence** — reads one sentence, stops, lets you repeat; `Space` replays, `←` `→` move, click any sentence to start from it.
  A period after an English title (`Mr.`, `Dr.`, `Sen.`, `St.`, `vs.`) or before a number (`No. 5`, `p. 12`), after an initial in
  any script (`J. R. R. Tolkien`, `Т. Г. Шевченко`) or after the number that starts a heading or list item (`1. Introduction`)
  doesn't end a sentence, and a short dialogue tag stays with its quote (`“Alan!” Tanya shouted.`).
  Footnote markers such as Wikipedia's `[1]` or `[13][14]`, right after a word or a period, stay with the sentence
  they follow and are highlighted with it, but aren't spoken, translated or checked in «Диктант»; a click on one still
  follows its link. The same goes for markers in text read «З буфера».
  A line break inside a paragraph (a speaker's name above the line in a transcript) separates words without ending the
  sentence; a double line break starts a new paragraph.
  On the last sentence, `→` / ⏭ (and the second `Enter` in «Диктант») play nothing and the panel says «Кінець тексту»;
  auto-pause shows the same note when it has read the last sentence. Moving back clears it.
- **Long sentences in parts** — «Ділити довгі речення» in «Налаштування» (off by default, green when on, remembered for the site) splits a
  sentence longer than 120 characters after a comma, semicolon, colon or dash, into parts of at least 4 words: as few and as
  even as its punctuation allows, and no longer than 120 characters where possible. Each part is a step of its own for the
  arrows, clicks, the counter, the highlight, playback and every mode; «Диктант» checks only the part that was played. `T`
  still translates the whole sentence, and a saved word gets the whole sentence as its context. Turning it on or off stops
  playback and continues from the start of the same sentence. Works for the page, a selection and «З буфера».
- **Practice modes** — the «Режим» select in «Налаштування»: «Читання» (read along, the default), «Без тексту»
  (listen and repeat by ear) or «Диктант» (write down what you heard). The choice is remembered like your voice and speed,
  and the panel's top row always shows the current mode next to the sentence counter, e.g. `Речення 3 / 12 · «Диктант»`.
- **Settings** (⚙ «Налаштування» / `O`) — the mode, voice, speed and pause controls and «Ділити довгі речення» live in a section inside the panel,
  opened and closed with ⚙ (the last button of the main row, green while open) or `O`. The panel starts with it closed,
  so it stays short on busy pages. The section stays open while you change values; a new voice or speed replays the
  sentence. It and «Мої слова» take turns: opening one closes the other. `Esc` closes it first, before it stops playback.
- **«Без тексту»** — the sentence is hidden in the panel («🙈 Текст приховано») and the article on the page is blurred while
  the panel is open; the current sentence keeps its outline and clicking a blurred sentence still jumps to it. Listen, repeat
  by ear, then press 👁 / `V` to reveal the current sentence (and its translation, if `T` is on) and check yourself.
  The next sentence is hidden again; auto-pause keeps working and never reveals the text by itself. On a selected fragment
  only the panel text is hidden.
- **«Диктант»** — the article is blurred as in «Без тексту»; the sentence plays and a field appears in the panel with the
  cursor in it. Type what you heard and press `Enter` to see a word-by-word comparison: correct words in green, missing
  words in grey and struck through, extra words in red, misspelled words in red with the correct word next to them
  (a wrong word in place of a right one counts as one misspelling). Click a missing or misspelled word to translate it
  (a misspelled one in its correct form) and save it with «➕ У список»; after that the cursor is back in the field. The
  original sentence is shown under the result and revealed on the page; a second `Enter` plays the next sentence with an
  empty field. In the field `Tab` plays the sentence again and `Esc` leaves it so the usual shortcuts work (a click on a
  sentence plays it and puts the cursor back in the field; the arrows don't); while you type they don't fire. 👁 / `V`
  means "I give up":
  it checks whatever you typed (even nothing) and shows the original. The comparison ignores case and punctuation (a dash or hyphen separates words) and treats
  straight and curly apostrophes and quotes as the same; numbers are compared as written ("5" is not "five").
  Auto-pause is off in this mode (its button is inactive) and works again in the other modes. A sentence you go back to
  starts with an empty field.
- **Auto-pause mode** (`A`) — keeps reading on its own and leaves a pause after each sentence (length is adjustable).
- **«Запис у паузі»** (⏺ / `R`) — hands-free shadowing with your own voice. With auto-pause on, each sentence goes: the
  sentence, the pause while you are recorded, the sentence again, your recording, the next sentence. The panel's state
  line says when to listen, when it records and when your recording plays. The pause has its usual length, counted from
  the moment the microphone is on; the microphone is on only then, never while the app speaks. With 🐢 on, only the first
  reading is slow. `Space`, `Esc`, a move, another mode, collapsing or closing the panel end it and turn the microphone
  off; turning only ⏺ off leaves auto-pause running. Only the last recording is kept (`P` plays it), and nothing is
  saved or sent anywhere. If the microphone isn't allowed, the panel says so, ⏺ turns off and auto-pause goes on without
  recording. On the last sentence all the steps run, then the panel says «Кінець тексту». Remembered for the site; the
  button is inactive while auto-pause is off, in «Диктант» and with «Без голосу».
- **«Спершу повільно»** (🐢 / `S`) — every time a sentence plays (`Space`, arrows, a click on a sentence, auto-pause,
  `Tab` in «Диктант») you hear it at 0.7× first and then, after a short pause, at the speed set on the slider. With the
  slider at 0.7× or lower the sentence is spoken once. Stopping or moving to another sentence before the normal pass
  cancels it; auto-pause leaves its pause after the normal pass. Works in every mode and is remembered for the site;
  word pronunciation (🔊 in the translation popup) is unchanged.
- **«Без голосу»** (🔇 / `N`) — for reading with the translation instead of listening: `←`, `→`, ⏮ / ⏭ and a click on a
  sentence only move to it (the counter, the highlight on the page and the translation `T` follow, the page scrolls to
  it) and nothing is spoken. `Space` / ▶ still plays the current sentence, slowly first if 🐢 is on. Turning it on stops
  the sentence being spoken and an auto-pause wait. Auto-pause is off while it is on (its button is inactive) and comes
  back when it is turned off. In «Диктант» it is ignored and inactive: every sentence is spoken there. Remembered for
  the site; word pronunciation (🔊) and «▶ Мій запис» are unaffected.
- **Record yourself** (`M`) — record your attempt; `M` again ends the recording and plays it back, and `P` plays the last
  one again from the start. While it plays the main button reads «Стоп», and that button, `Space`, `Esc`, moving to
  another sentence, closing or collapsing the panel stop it. The same actions end a recording in progress without playing
  it (`P` plays it later): nothing is spoken while the microphone is on.
- **Translate** — double-click a word (or select a phrase) for its translation with meanings by part of speech and 🔊 pronunciation; `T` shows the translation of the whole sentence.
  Ukrainian text is translated into English, everything else into Ukrainian. The direction for `T` follows the text being
  read (the button shows 🇬🇧 or 🇺🇦); for a selected word or phrase it is decided separately, so a Ukrainian word in an
  English text is translated into English and pronounced by a Ukrainian voice.
  If a sentence couldn't be translated, playing it again or coming back to it tries again.
  A word selected inside a text field (`<input>`, `<textarea>`) opens the popup under the field and is saved with the
  field's sentence; password fields are never read or translated.
  Words in the panel translate too: the sentence the panel shows (also text read «З буфера», which isn't on the page)
  and, in «Диктант», the original under the result; in the result itself, one click on a missing or misspelled word. The
  popup opens above the panel (below it when the panel is at the top of the window), and a word saved from there gets
  the current sentence as its context. Nothing to translate while «Без тексту» hides the sentence; the sentence
  translation, the other words of the «Диктант» result and the panel's fields don't open the popup.
- **Text from the clipboard** (📋 «З буфера» / `C`) — for text the app can't see on the page, such as a test case in a
  Jira app, which is another site's iframe: copy it there (`Ctrl+C`) and press «З буфера». The copied text replaces the
  current one and is read sentence by sentence from the start, in its own language (see Voices); «T», «Без тексту»
  and «Диктант» work as usual, nothing is highlighted on the page, and the article's saved position is kept. It stays until the next
  «З буфера» or until the page's address changes. Chrome asks once per site to allow reading the clipboard; if that is
  refused, a field appears in the panel to paste into (`Ctrl+V`; `Esc` hides it).
- **A selection** — select more than a few words on the page and press the bookmarklet, with the panel open, closed or
  collapsed: only the selection is read, from its first sentence. Like copied text it isn't highlighted on the page,
  the article's saved position is kept, and it stays until another selection, «З буфера» or a new address (or a reload).
  Pressing the bookmarklet again with the same selection doesn't restart it. The panel's own text is never read this way.
- **My words** (`L`) — save words with the sentence they came from and copy the list as a ready prompt for an AI chat.
  With Tampermonkey it is one list for every site; the bookmarklet keeps a separate list on each site (the page's own
  storage), and «Мої слова» says so: «Список лише цього сайту (jira.example.com): на інших сайтах — свої».
- **Collapse to translation only** (▁ / `H`) — the panel folds into a small «🎧 Розгорнути» chip in the bottom-right
  corner, for reading the page yourself: speech, auto-pause and a recording stop, and nothing on the page is highlighted
  or blurred. A double-click on a word or a selected phrase still opens the translation popup, and «➕ У список» saves the
  word with its sentence. A click on a sentence doesn't move to it (on a Jira issue it still doesn't open the editor), and
  every key except `H` (expand) and `Esc` (close the popup) is the page's again. «🎧 Розгорнути», `H` or the bookmarklet
  bring the panel back on the same sentence, whatever is selected; only the bookmarklet reads a new selection instead.
  ✕ on the chip closes the app. The panel always opens expanded.
- **Resize and move the panel** — drag any edge or corner to resize it (the cursor changes near them; at least
  340×180px) and drag its top row to move it. A taller panel shows more of a long sentence; «Налаштування», «Мої слова»
  and the «Диктант» field add their height on top, growing the panel upwards from its bottom edge. The panel always
  stays inside the window: a smaller window shrinks or moves it into view for the time being, and the chosen layout
  comes back when the window is large again. The size and place are remembered per site, so Jira and a blog each keep
  their own; a double-click on the top row brings back the default. Below about 600px of width the buttons show only
  their icons, with the same tooltips. The translation popup is never placed under the panel, wherever it is.
- **Any site** — finds the main text and skips menus, sidebars, comments and code blocks; links and formatting keep working.
  Only the article is read: photo captions and credits, text placed off-screen or hidden for screen readers, footnote
  and reference lists and lists of other articles ("Most viewed") are left out, and reading ends before the sections
  that follow an article, such as Wikipedia's See also, Notes, References, Further reading and External links (also in
  a few other languages, e.g. «Примітки», «Див. також»); a section such as "Notes" followed by more of the article is
  still read. On a Fabulang story the reading starts at the story's first
  paragraph, after the site's instructions, and stops before the quiz.
  On a page without ordinary paragraphs (an old essay or a comment page in a layout table, an article made of `div`s)
  the text is looked for in any element, without menus, footers and data tables.
- **Follows the page** — when the page puts new text in place of the old one while the panel is open (another article in a
  single-page app, the browser's Back, another issue in Jira), the panel moves to it by itself: speech stops, the new
  text is read sentence by sentence from the position saved for its address (sentence 1 if none), and the old page's
  position stays with the old page. The same happens when the current sentence disappears from the page without the
  address changing. Text added below (infinite scroll, "load more") is not added and doesn't interrupt playback; a
  `#fragment` link, such as a footnote, or a new query (`?tab=…`) isn't a new address.
- **Jira issue pages** — on a Jira Cloud issue the panel reads the issue's own text: the summary, then the description
  (with its headings and lists), then the comment bodies, in the order the page shows them. Field labels, the other
  fields, comment authors and dates are left out, logged in or not. Highlighting, the arrows, «Без тексту», «Диктант»
  and word translation work as on an article; a saved word gets the issue's summary as its source. While the panel is
  open, a click on a sentence goes to it and a double-click translates a word without opening Jira's editor; links
  still work, and once the panel is closed a click opens the editor as usual. A description or
  comment open in Jira's editor is never read or touched (select its text and press the bookmarklet, or use
  «З буфера»). Only the comments on the page when the panel opens are read; later ones come in after moving to another
  issue and back, which the open panel follows.
- **Voices** — uses the browser's speech engine; pick any installed voice and speed in «Налаштування». The best voice
  for the language of the text is the default, and the list offers that language's voices. The language is the page's,
  unless the alphabet of the text says otherwise: mostly Latin letters on a page in a Cyrillic language are read as
  English, mostly Cyrillic letters on a page in a Latin-script language as Ukrainian (German text on an English page
  isn't recognised). It is decided once for the whole text: the page, a selection or «З буфера». A voice chosen for a
  text in another language than the page's is remembered separately, so the voice chosen for the page's language stays.
  macOS novelty voices (Albert, Bad News, Bahh, Bells, Boing, Bubbles, Cellos, Good News, Jester, Organ, Superstar,
  Trinoids, Whisper, Wobble, Zarvox) are left out of the list; if one was saved for the site, the default voice is used
  instead.

No accounts and no servers: text-to-speech runs in the browser, translation uses Google Translate (with MyMemory as a fallback).

## Install

**Tampermonkey (recommended, auto-updates).** Install [Tampermonkey](https://www.tampermonkey.net/), then open
[`dist/shadow-reader.user.js`](https://raw.githubusercontent.com/YuraRavaR/shadow-reader/main/dist/shadow-reader.user.js) — Tampermonkey offers to install it.
On Fabulang stories a 🎧 button appears; on any other page press `Alt/⌥ + Shift + L` or use the Tampermonkey menu.

**Bookmarklet (auto-updates).** Open the [install page](https://yuraravar.github.io/shadow-reader/) and drag the button to your bookmarks bar.
Click the bookmark on any page. The bookmark is a short loader that runs the latest version from GitHub Pages, so you never
have to replace it (a bookmark made before v1.6 holds a frozen copy of the app — replace it once).
On sites with a strict Content Security Policy (e.g. GitHub) the bookmarklet can't load the script and shows a message
saying so — use Tampermonkey there. (Even the old self-contained bookmarklet lost translation on GitHub, whose CSP blocks the translation API.)

> 💡 The most natural voices are the free *Premium* / *Enhanced* ones. On macOS: System Settings → Accessibility →
> Spoken Content → System Voice → Manage Voices… → English (e.g. *Zoe (Premium)*), then restart the browser.

## Keyboard shortcuts

They work as soon as the panel opens, even if a text field or an iframe on the page had the focus. A text field you click
later gets the keys as usual.

| Key | Action |
| --- | --- |
| `Space` | play / replay the current sentence; stop what is playing |
| `←` `→` | previous / next sentence |
| `V` | reveal the current sentence («Без тексту») / give up and check («Диктант») |
| `Enter` / `Enter` | in the «Диктант» field: check / next sentence |
| `Tab` | in the «Диктант» field: play the sentence again |
| `A` | auto-pause mode on/off |
| `R` | «Запис у паузі» on/off: auto-pause records you, then plays the sentence and your recording |
| `S` | «Спершу повільно» on/off: each sentence at 0.7×, then at your speed |
| `N` | «Без голосу» on/off: move between sentences without speaking them |
| `M` / `P` | record yourself, again to end and listen / play your recording from the start |
| `T` | translation of the current sentence |
| `L` | my words list |
| `C` | read the copied text («З буфера») |
| `H` | collapse the panel to translation only / expand it again |
| `O` | settings («Налаштування»): mode, voice, speed, pause |
| `Esc` / `Esc Esc` | stop / close the panel; closes the translation popup or «Налаштування» first; in the «Диктант» field `Esc` closes the popup, then leaves the field |

## Roadmap

Planned ideas — a pronunciation check, long sentences split at commas, saved words highlighted on other pages and more — are in [ROADMAP.md](ROADMAP.md).

## Development

```bash
npm install
npx playwright install chromium
npm test          # builds dist/ and docs/, then runs the Playwright tests
```

- `src/shadow-reader.js` — the whole app (no dependencies); `scripts/build.mjs` turns it (and `CHANGELOG.md`, via `scripts/changelog.mjs`; `scripts/version.mjs` reads the version) into the userscript, the install page and the script the bookmarklet loads from Pages (`docs/shadow-reader.js`).
- `CHANGELOG.md` — release notes, written once in English: a `## X.Y.Z — YYYY-MM-DD` section per version with short bullet lines.
  The install page shows the last 3 versions under «Що нового». The build fails if the current version
  has no section, so add it when you bump the version.
- Releasing — [RELEASING.md](RELEASING.md) lists the steps and the smoke-test checklist. `npm run --silent notes` (`scripts/notes.mjs`)
  prints the current version's `CHANGELOG.md` section (bullets only), which becomes the GitHub Release body.
- `tests/` — Playwright Test specs. Speech synthesis and translation APIs are replaced with fakes
  (`tests/helpers/fixtures.ts`), pages are served from `tests/fixtures/` via `page.route`.
- `exploratory/` — exploratory testing of the bookmarklet on live sites in real Chrome: the sites and charters, session
  reports, the open findings to re-check, and small scripts to drive Chrome ([exploratory/README.md](exploratory/README.md)).
- Built files in `dist/`, `docs/index.html` and `docs/shadow-reader.js` are committed (Tampermonkey and GitHub Pages install from them); CI checks they are up to date.

## License

MIT
