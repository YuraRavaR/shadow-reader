# Roadmap

Ideas for future versions, grouped by what they train.

## Next

The next versions train listening, in this order:

1. **"No text" mode** (see *Listening*)
2. **Dictation** (see *Listening*)
3. **Slow, then normal speed** (see *Pronunciation*)

Everything below is not in priority order.

## Pronunciation

- [ ] **Pronunciation check.** Say the sentence out loud; speech recognition (Web Speech API) compares what it heard with the text and highlights words it missed or heard differently — e.g. *confident* turns red if it was unclear. Feedback on whether you'd be understood, not just a recording to listen to. Chrome only; audio is sent to Google for recognition, so the check is opt-in and the UI says so.
- [ ] **Transcription and real pronunciation in the translation popup.** Show IPA (e.g. /ˈkɒnfɪdənt/) and 🇬🇧 / 🇺🇸 buttons with recordings of real speakers from a free dictionary API (dictionaryapi.dev). More reliable than synthesized speech for single words.
- [ ] **Slow, then normal speed.** Play the sentence at 0.7× first, then at normal speed. Optionally split long sentences into chunks at commas to repeat them part by part.

## Listening

- [ ] **"No text" mode.** Hide the sentence: listen and repeat by ear, then reveal the text to check yourself — real shadowing instead of reading aloud.
- [ ] **Dictation.** Listen to a sentence, type what you heard, see the diff: missing words and spelling mistakes. Trains listening comprehension and spelling.

## Words

- [ ] **Highlight saved words on other pages.** Words from *My words* are underlined when they appear again — review in a new context. Userscript only: the bookmarklet doesn't run on every page.
- [ ] **Save the whole sentence.** A button to add the current sentence or phrase to *My words*, not just a single word.

## Other

- [x] **Any website, not only Fabulang** — articles, blogs, documentation (done in v1.4).
- [ ] **Mark stories as finished.** See which stories you've already worked through.
- [ ] **Daily practice count.** How many sentences you practised each day.
- [ ] **Target language setting** (maybe, if it goes public). Translate into a language other than Ukrainian; touches UI strings, translation calls and the AI prompt.
