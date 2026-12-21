# Prototype: can Chrome's speech recognition check pronunciation?

Throwaway code for [issue #65](https://github.com/YuraRavaR/shadow-reader/issues/65). It stays on this branch, is never merged, and is thrown away once the verdict is recorded in the issue.

**The question:** recognition tends to guess the right word from the context even when it was pronounced badly. Does it still show a learner which word was unclear?

Chrome sends the audio to Google for recognition. The panel says so and listens only after you agree and press «Читати».

## Start

Desktop Chrome, on a story page such as <https://www.fabulang.com/en/en/stories/b1-just-be-confident>. It refuses to run anywhere else.

- **DevTools console:** open the [raw script](https://raw.githubusercontent.com/YuraRavaR/shadow-reader/prototype/pronunciation-check/prototype/pronunciation-check/pronunciation-check.user.js), copy all of it, paste it into the console on the story page and press Enter. The first time, Chrome asks you to type `allow pasting`. After a reload or on another story, paste it again; the attempts are kept.
- **Tampermonkey:** open the same link and install it. The panel then appears on every story page. Remove it when you are done.

If Shadow Reader is on the page, stop its voice before reading, and collapse or move its panel if the two overlap.

## One attempt

1. Pick a sentence with the arrows.
2. Choose «Звичайно» (a normal reading) or «З помилкою» (with a mistake); for a mistake, click the word you will mispronounce.
3. Press «Читати», allow the microphone, and read the sentence in one go.

Ten of each kind are wanted. An attempt can be repeated (the new reading replaces the old one) or deleted. No speech, a refused microphone, no network and a cancelled reading show a message and aren't counted.

«Копіювати таблицю» copies the attempts as a Markdown table for the issue.

## Read the result

In the table (the panel explains its own marks under each result):

- `ship → sheep`: the sentence has "ship", "sheep" was recognised. `ship (missing)`: not recognised at all. `+the`: recognised, but not in the sentence.
- **Bold** in the table's flagged words: the word chosen for the mistake. `the (2)`: the second "the" of the sentence.
- A mistake counts as flagged only when the chosen word itself is flagged. A normal reading counts as flagged when anything is, an extra word included.
- Only Chrome's first variant is compared. The others are shown after the attempt for information.

The rule from the issue: **go** if at least 7 of the 10 mistakes are flagged on the right word and at most 2 of the 10 normal readings are flagged at all.

## What may flag a word that was said well

The comparison is the one «Диктант» uses, unchanged, so these count as differences:

- numbers written as digits: "five" / "5", "ten thirty" / "10:30";
- spelling variants: "okay" / "ok", "colour" / "color", "Mr" / "Mister";
- contractions joined or split: "I'm" / "I am", "gonna" / "going to";
- compounds written differently: "good-bye" / "goodbye", "any more" / "anymore";
- names and rare words, which recognition replaces with common ones;
- a pause: Chrome may take it for the end, and the rest of the sentence is then missing. Prefer short sentences.

Capitals, punctuation and the shape of apostrophes don't matter to the comparison.
