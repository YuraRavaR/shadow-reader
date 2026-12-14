# Roadmap

Ideas for future versions, grouped by what they train.

## Next

No version is planned yet. Everything below is not in priority order.

## Pronunciation

- [ ] **Pronunciation check.** Say the sentence out loud; speech recognition (Web Speech API) compares what it heard with the text and highlights words it missed or heard differently — e.g. *confident* turns red if it was unclear. Feedback on whether you'd be understood, not just a recording to listen to. Chrome only; audio is sent to Google for recognition, so the check is opt-in and the UI says so.
- [ ] **Transcription and real pronunciation in the translation popup.** Show IPA (e.g. /ˈkɒnfɪdənt/) and 🇬🇧 / 🇺🇸 buttons with recordings of real speakers from a free dictionary API (dictionaryapi.dev). More reliable than synthesized speech for single words.
- [x] **Slow, then normal speed.** Play the sentence at 0.7× first, then at normal speed (done in v1.9).
- [ ] **Split long sentences at commas.** Split a long sentence into chunks at commas to repeat it part by part.

## Listening

- [x] **"No text" mode.** Hide the sentence: listen and repeat by ear, then reveal the text to check yourself — real shadowing instead of reading aloud (done in v1.7).
- [x] **Dictation.** Listen to a sentence, type what you heard, see the diff: missing words and spelling mistakes. Trains listening comprehension and spelling (done in v1.8).

## Words

- [ ] **Highlight saved words on other pages.** Words from *My words* are underlined when they appear again — review in a new context. Userscript only: the bookmarklet doesn't run on every page.
- [x] **Words from the panel text.** Translate and save words in the sentence the panel shows, e.g. text read «З буфера» (done in v1.11).
- [ ] **Save the whole sentence.** A button to add the current sentence or phrase to *My words*, not just a single word.

## Other

- [x] **Any website, not only Fabulang** — articles, blogs, documentation (done in v1.4).
- [x] **Text the page doesn't show the app.** Read copied text («З буфера» / C), e.g. a Jira app's test case inside another site's iframe (done in v1.10).
- [x] **A panel that stays out of the way.** Settings in a ⚙ section, a panel you can resize and move, and «Без голосу» (🔇) for reading with the translation (done in v1.11).
- [x] **Jira issue pages.** Read a Jira Cloud issue's summary, description and comments; a click goes to the sentence instead of opening Jira's editor (done in v1.12).
- [x] **Read a page yourself, translate a word now and then.** Collapse the panel to a chip (▁ / H) that keeps only word translation (done in v1.13).
- [ ] **Mark stories as finished.** See which stories you've already worked through.
- [ ] **Daily practice count.** How many sentences you practised each day.
- [ ] **Target language setting** (maybe, if it goes public). Translate into a language other than Ukrainian; touches UI strings, translation calls and the AI prompt.
