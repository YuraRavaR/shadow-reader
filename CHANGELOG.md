# Changelog

User-facing changes in each version of Shadow Reader, newest first.

## 1.12.0 — 2026-12-09

- Jira issue pages: the panel reads the issue's own text — the summary, the description and the comments, in page order — and skips field labels, the other fields, comment authors and dates. A description or comment open in Jira's editor is left alone.
- On a Jira issue, while the panel is open, a click on a sentence goes to it and a double-click translates a word, without opening Jira's editor. Links and mentions still work, and with the panel closed a click opens the editor as usual.

## 1.11.0 — 2026-12-09

- Double-click a word in the panel, or select a phrase there, to translate it and save it to «Мої слова» with the sentence. This works for text read «З буфера», which isn't on the page, and for the original shown after a «Диктант» check.
- New «Без голосу» toggle (🔇 / N): the arrows, ⏮ / ⏭ and a click on a sentence only move to it, without speaking, for reading with the translation. Space still plays the sentence.
- Resize the panel by any edge or corner and move it by its top row. Each site remembers its size and place, and a double-click on the top row brings back the default.
- The mode, voice, speed and pause moved into a ⚙ «Налаштування» section (O), so the panel is shorter. The top row now shows the current mode.

## 1.10.0 — 2026-12-01

- New «📋 З буфера» button (C): copy text the app can't see on the page — for example a test case in a Jira app — and it is read sentence by sentence.
- The copied text starts from its first sentence and doesn't move your place in the article; if Chrome won't let the app read the clipboard, a field in the panel takes Ctrl+V instead.
- Translating a word selected in a text field now opens the popup next to the field and saves the field's sentence with the word; password fields are ignored.

## 1.9.0 — 2026-11-30

- New «Спершу повільно» toggle (🐢 / S): hear each sentence at 0.7× first, then, after a short pause, at the speed set on the slider; your choice is remembered.
- It works in every mode and every way a sentence plays: Space, arrows, a click on a sentence, auto-pause and Tab in «Диктант». With the slider at 0.7× or lower you hear the sentence once.
- With auto-pause on, the pause to repeat comes after the normal-speed pass and is as long as without the slow pass.

## 1.8.0 — 2026-11-30

- New «Диктант» mode: listen to a sentence, type what you heard and press Enter to see which words you missed or misspelled.
- Correct words are green, missing ones grey, extra ones red and misspelled ones red with the right word next to them; the original sentence is shown underneath.
- In the answer field: Enter checks, a second Enter plays the next sentence, Tab replays, 👁 / V gives up and shows the original.

## 1.7.0 — 2026-11-30

- Choose a practice mode in the panel: «Читання» (as before) or the new «Без тексту»; your choice is remembered.
- «Без тексту» hides the sentence and blurs the article: listen, repeat by ear, then press 👁 / V to check yourself.
- Every sentence starts hidden, and its translation (T) shows only after you reveal it.

## 1.6.0 — 2026-11-30

- The bookmarklet now updates itself — replace your old bookmark one last time.
- On sites that block bookmarklets (e.g. GitHub) you now get a message pointing to Tampermonkey.
- The install page shows what's new in each version.

## 1.5.0 — 2026-11-28

- First public release.
- Listen to any web page sentence by sentence and repeat after the voice; auto-pause leaves time to repeat.
- Record yourself and compare with the original.
- Double-click a word to translate it to Ukrainian, save it with its sentence and copy your word list for Anki.
- Install as a Tampermonkey userscript (updates automatically) or as a bookmarklet.
