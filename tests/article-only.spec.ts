import { test, expect, type Reader } from './helpers/fixtures';

/** What the panel reads on the `paper` fixture: the article, without captions, credits, hidden text, footnotes or "Most viewed". */
const PAPER = [
  'A job that changed me: teaching English in Japan',
  'I moved to Osaka when I was twenty-two years old.',
  'I knew almost nothing about the country.',
  'My first class was a complete disaster.',
  'Nobody in the room said a word.',
  'By the end of the year, the students had taught me far more than I taught them.',
  'Teaching is learning twice.',
];
/** …and on the `wikipedia` fixture: the article up to See also, without the thumbnail's caption. */
const WIKIPEDIA = [
  'Language',
  'Language is a structured system of communication.',
  'Language can be vocalized as in speech, or manual as in sign.',
  'Human language capacity is represented in the brain.',
  'It is learned in early childhood.',
  'Origin',
  'Theories about the origin of language differ.',
  'Most of them date it to the Stone Age.',
];

async function openPaper(reader: Reader) {
  await reader.open('paper');
  await reader.runBookmarklet();
}

test.describe('Only the article is read', () => {
  test('a news article: captions, photo credits, hidden text, footnotes and "Most viewed" are skipped', async ({ reader }) => {
    await openPaper(reader);
    expect(await reader.sentences()).toEqual(PAPER);
  });

  test('captions and photo credits are not read', async ({ reader }) => {
    await openPaper(reader);
    const text = (await reader.sentences()).join(' ');
    for (const caption of ['rice fields', 'Photograph:', 'Composite:', 'Getty Images', 'hide caption', 'morning bus']) {
      expect(text).not.toContain(caption);
    }
  });

  test('text off-screen or hidden for screen readers is neither read nor wrapped', async ({ reader, page }) => {
    await openPaper(reader);
    const text = (await reader.sentences()).join(' ');
    for (const hidden of ['after newsletter promotion', 'Skip past', 'advertisement']) expect(text).not.toContain(hidden);
    // the screen-reader text inside a sentence stays in the page as it was, outside the sentence's highlight
    await expect(page.locator('.visually-hidden')).toHaveText(' Skip past the newsletter promotion.');
    await expect(page.locator('.visually-hidden .flr-s, .after-promo .flr-s, .sr-only .flr-s')).toHaveCount(0);
  });

  test('"Most viewed" and a footnote list are not read; every sentence spoken is one the user can see', async ({ reader, page }) => {
    await openPaper(reader);
    const text = (await reader.sentences()).join(' ');
    for (const other of ['Most viewed', 'tyranny', 'Robert Reich', 'letters by hand', 'The school closed']) expect(text).not.toContain(other);

    await page.keyboard.press('a'); // auto-pause through the whole article
    await page.keyboard.press(' ');
    await expect.poll(() => reader.spoken(), { timeout: 15_000 }).toEqual(PAPER);
  });

  test('the same holds when the page renders the article again while the panel is open', async ({ reader, page }) => {
    await reader.open('paper');
    const html = await page.locator('main').innerHTML();
    await reader.runBookmarklet();
    await page.locator('main').evaluate((main, html) => { main.innerHTML = html; }, html); // the same page, rendered anew
    await expect(page.locator('.flr-s')).toHaveCount(0);
    await expect.poll(() => reader.sentences()).toEqual(PAPER);
    await expect(page.locator('.after-promo .flr-s, .visually-hidden .flr-s, [data-component] .flr-s')).toHaveCount(0);
    await expect(reader.text).toHaveText(PAPER[0]);
  });

  test('article text is not mistaken for something else', async ({ reader, page }) => {
    await reader.open('paper');
    await page.evaluate(() => {
      const body = document.getElementById('maincontent')!;
      body.className = 'article-body incredible-story unrelated-tags has-captions'; // words that only contain a marker word
      const ps = body.querySelectorAll(':scope > p');
      ps[1].before(Object.assign(document.createElement('h2'), { textContent: 'Notes' })); // a section in the middle
      ps[3].before(Object.assign(document.createElement('h2'), { textContent: 'Back home' }));
      const poem = document.createElement('figure'); // a figure without a picture
      poem.innerHTML = '<p>The rain fell softly on the hills.</p>';
      body.append(poem);
      // the page scrolls inside its own box, scrolled to the end: the text above is out of view, not hidden
      Object.assign(document.querySelector('main')!.style, { height: '200px', overflow: 'auto' });
      document.querySelector('main')!.scrollTop = 10_000;
    });
    await reader.runBookmarklet();
    expect(await reader.sentences()).toEqual([
      ...PAPER.slice(0, 3), 'Notes', ...PAPER.slice(3, 5), 'Back home', ...PAPER.slice(5), 'The rain fell softly on the hills.',
    ]);
  });

  test.describe('Wikipedia', () => {
    test('reading ends before the first of See also / Notes / References / Further reading / External links', async ({ reader }) => {
      await reader.open('wikipedia');
      await reader.runBookmarklet();
      expect(await reader.sentences()).toEqual(WIKIPEDIA);
    });

    for (const heading of ['References', 'Notes', 'Further reading', 'External links', 'Bibliography', 'Footnotes', 'Sources',
      'Див. також', 'Примітки', 'Siehe auch', 'Einzelnachweise', 'Voir aussi', 'Véase también']) {
      test(`a section headed "${heading}" ends the article too`, async ({ reader, page }) => {
        await reader.open('wikipedia');
        await page.evaluate(h => { document.getElementById('See_also')!.textContent = h; }, heading);
        await reader.runBookmarklet();
        expect(await reader.sentences()).toEqual(WIKIPEDIA);
      });
    }

    test('a footnote list is not read even without a heading before it', async ({ reader, page }) => {
      await reader.open('wikipedia');
      await page.evaluate(() => { // the notes list right after the article's text, the headings after it gone
        const notes = document.querySelector('.reflist')!;
        document.querySelector('#Origin')!.parentElement!.before(notes);
        document.querySelectorAll('h2:not(#Origin)').forEach(h => h.remove());
        document.querySelectorAll('ul').forEach(l => l.remove());
      });
      await reader.runBookmarklet();
      const text = (await reader.sentences()).join(' ');
      expect(text).toContain('Most of them date it to the Stone Age.');
      expect(text).not.toContain('Some linguists');
    });

    test('a heading that only mentions a reference word is read with its section', async ({ reader, page }) => {
      await reader.open('wikipedia');
      await page.evaluate(() => { document.getElementById('Origin')!.textContent = 'Notes on the origin'; });
      await reader.runBookmarklet();
      expect(await reader.sentences()).toEqual([...WIKIPEDIA.slice(0, 5), 'Notes on the origin', ...WIKIPEDIA.slice(6)]);
    });
  });

  test.describe('Fabulang', () => {
    test('a German story: sentence 1 is the story\'s first sentence, not the English instructions', async ({ reader, page }) => {
      await reader.open('fabulangDe');
      await reader.runBookmarklet();
      expect(await reader.sentences()).toEqual([
        'Das Taxi kam an, und Jennifer stieg ein.',
        'Sie öffnete ihr Touristenführer-Buch.',
        '„Ich möchte die Statue der Tänzer sehen“, sagte sie und las von der Seite.',
      ]);
      await expect(reader.counter).toHaveText('Речення 1 / 3');
      await page.keyboard.press(' ');
      await expect.poll(() => reader.spoken()).toEqual(['Das Taxi kam an, und Jennifer stieg ein.']);
    });
  });
});
