import { test, expect, type Reader } from './helpers/fixtures';
import type { Page } from '@playwright/test';

/** The page's text and the place of each of its elements (but inline ones), without the app's own. */
const layout = (page: Page) => page.evaluate(() => {
  const own = [...document.querySelectorAll<HTMLElement>('#flr-panel,#flr-pop,#flr-mini')];
  const shown = own.map(e => e.style.display);
  own.forEach(e => { e.style.display = 'none'; });
  const boxes = [...document.querySelectorAll('body *:not(.flr-s)')].filter(e => getComputedStyle(e).display !== 'inline' && !own.some(o => o.contains(e)))
    .map(e => { const r = e.getBoundingClientRect(); return [e.tagName, r.x, r.y, r.width, r.height].join(' '); });
  const res = { text: document.body.innerText, boxes };
  own.forEach((e, i) => { e.style.display = shown[i]; });
  return res;
});

test.describe('Line breaks', () => {
  const SENTENCES = [
    'Six minutes: tests and exams',
    'Note: This is not a word-for-word transcript.',
    'Georgie Hi Phil.',
    'Phil You know what?',
    'Tests are getting harder every year',
    'Georgie Well, I quite enjoyed them when I was at school.',
  ];

  test('a line break separates words, a double one starts a new paragraph; the page stays as it was', async ({ reader, page }) => {
    await reader.open('transcript');
    const before = await layout(page);
    await reader.runBookmarklet();
    expect(await reader.sentences()).toEqual(SENTENCES);
    expect(await layout(page)).toEqual(before);

    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
    await expect(reader.text).toHaveText('Phil You know what?');
    await expect.poll(async () => (await reader.spoken()).at(-1)).toBe('Phil You know what?');
    await page.keyboard.press('t');
    await expect(reader.translation).toHaveText('[uk] Phil You know what?');
  });

  test('the space is still there when the same text is read again', async ({ reader, page }) => {
    await reader.open('transcript');
    await reader.runBookmarklet();
    await reader.panel.locator('.flr-x').click();
    await page.evaluate(() => history.pushState({}, '', '/six-minutes/tests-2')); // a new address: the page is read anew
    await reader.runBookmarklet();
    expect(await reader.sentences()).toEqual(SENTENCES);
  });
});

test.describe('Pages without ordinary paragraphs', () => {
  const TEXT = {
    essay: [
      'July 2023',
      'If you collected lists of ways to do good work, what would they have in common?',
      'I decided to find out by making one.',
      'Partly my goal was to write a guide for anyone.',
      'But I was also curious',
      'The table above is short.',
      'The list goes on.',
      'Work on what you like, not on what looks good.',
      'That is all there is to it.',
    ],
    comments: [
      'I have a few qualms with this app:',
      'You can already build such a system yourself.',
      'It takes an evening, and after that you only need to keep a small server running at home.',
      'Many people want something that simply works, even when they are offline.',
      'The nice part is that nobody has to think about it at all.',
      'Our team asked the same question twenty years ago.',
      'Good luck!',
    ],
    divs: [
      'The night train',
      'By Jane Smith',
      'The train left at nine, and nobody was on the platform.',
      'I found my seat.',
      'It was a long way to the sea.',
      'The lights went out.',
      'We slept.',
      'In the morning the window was full of blue, and somebody was singing.',
    ],
  };
  const NAMES = {
    essay: 'an essay in a layout table, paragraphs set apart by double line breaks',
    comments: 'a comment page in a layout table',
    divs: 'an article made of divs',
  };

  for (const site of ['essay', 'comments', 'divs'] as const) {
    test(`${NAMES[site]}: only its text is read, highlighted, and a click on a sentence goes to it`, async ({ reader, page }) => {
      await reader.open(site);
      const before = await layout(page);
      await reader.runBookmarklet();
      expect(await reader.sentences()).toEqual(TEXT[site]); // no menu, footer, caption or data table
      expect(await layout(page)).toEqual(before);
      await expect(reader.sentence(0)).toHaveClass(/flr-cur/);

      const last = TEXT[site].length - 1;
      await reader.sentence(last).click();
      await expect(reader.counter).toHaveText(`Речення ${last + 1} / ${last + 1}`);
      await expect(reader.sentence(last)).toHaveClass(/flr-cur/);
      await expect(reader.sentence(0)).not.toHaveClass(/flr-cur/);
      await expect.poll(async () => (await reader.spoken()).at(-1)).toBe(TEXT[site][last]);

      await page.evaluate(() => history.pushState({}, '', '/another')); // the same text under a new address is read again
      await expect(reader.counter).toHaveText(`Речення 1 / ${last + 1}`);
      expect(await reader.sentences()).toEqual(TEXT[site]);
    });
  }

  test('the wider search is only a fallback: with one ordinary paragraph the divs and the table around it stay unread', async ({ reader, page }) => {
    await reader.open('divs');
    await page.evaluate(() => {
      const p = document.createElement('p');
      p.textContent = 'An ordinary paragraph is enough for the ordinary search to find the text.';
      document.querySelector('.body')!.append(p);
    });
    await reader.runBookmarklet();
    expect(await reader.sentences()).toEqual(['An ordinary paragraph is enough for the ordinary search to find the text.']);
  });
});

test.describe('The wider search on a page that is still loading', () => {
  const BANNER = 'We use a few cookies here to remember what you have read before.';
  const ARTICLE = ['The first ordinary paragraph has come at last, a little late.', 'It is the one to read.'];
  /** The panel is opened while the page shows only a banner in a div. */
  const openEarly = async (reader: Reader, page: Page) => {
    await reader.open('blog');
    await page.evaluate(t => { document.body.innerHTML = `<div>${t}</div>`; }, BANNER);
    await reader.runBookmarklet();
    expect(await reader.sentences()).toEqual([BANNER]);
  };
  const addArticle = (page: Page) => page.evaluate(t => {
    const p = document.createElement('p'); p.textContent = t; document.body.append(p);
  }, ARTICLE.join(' '));

  test('ordinary paragraphs that come later are read instead of what it found', async ({ reader, page }) => {
    await openEarly(reader, page);
    await addArticle(page);
    await expect(reader.counter).toHaveText('Речення 1 / 2');
    expect(await reader.sentences()).toEqual(ARTICLE);
    await expect(page.locator('.flr-cur')).toHaveCount(1);
  });

  test('once the learner has started, the text stays', async ({ reader, page }) => {
    await openEarly(reader, page);
    await addArticle(page);
    await page.keyboard.press(' ');
    await expect.poll(() => reader.spoken()).toEqual([BANNER]);
    await page.waitForTimeout(700); // longer than the page needs to count as rendered
    expect(await reader.sentences()).toEqual([BANNER]);
  });
});

test.describe('A new selection', () => {
  const PICKED = ['The auto-waiting feature is a game changer.', 'You no longer need explicit waits, e.g. sleeps or polling loops!', "Isn't that great?"];
  const OTHER = ['I have used Selenium for years.', 'It was fine, but flaky tests were a daily pain.'];
  const savedPos = (page: Page) => page.evaluate(() => localStorage.getItem('flr-pos:/why-playwright'));
  /** Selects the article's nth paragraph with a triple click, as a learner does. */
  const pick = (page: Page, nth: number) => page.locator('article p').nth(nth).click({ clickCount: 3, position: { x: 5, y: 8 } });

  for (const state of ['open', 'closed', 'collapsed'] as const) {
    test(`with the panel ${state}, the bookmarklet reads it from its first sentence and the article's position is kept`, async ({ reader, page }) => {
      await reader.open('blog');
      await reader.runBookmarklet();
      for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowRight');
      expect(await savedPos(page)).toBe('2');
      if (state === 'closed') await reader.panel.locator('.flr-x').click();
      if (state === 'collapsed') await page.keyboard.press('h');

      await pick(page, 2);
      await reader.runBookmarklet();
      await expect(reader.panel).toBeVisible();
      await expect(reader.counter).toHaveText('Речення 1 / 3');
      expect(await reader.sentences()).toEqual(PICKED);
      await expect(page.locator('.flr-s.flr-cur')).toHaveCount(0); // the article's sentence is no longer the current one

      await page.keyboard.press('ArrowRight');
      await expect(reader.counter).toHaveText('Речення 2 / 3');
      await expect.poll(async () => (await reader.spoken()).at(-1)).toBe(PICKED[1]);
      expect(await savedPos(page)).toBe('2');
    });
  }

  test('on a page with a saved position: read from its start; after a reload the article goes on where it was', async ({ reader, page }) => {
    await reader.open('blog');
    await page.evaluate(() => localStorage.setItem('flr-pos:/why-playwright', '4'));
    await pick(page, 2);
    await reader.runBookmarklet();
    await expect(reader.counter).toHaveText('Речення 1 / 3');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(reader.counter).toHaveText('Речення 3 / 3');
    expect(await savedPos(page)).toBe('4');

    await page.reload();
    await reader.runBookmarklet();
    await expect(reader.counter).toHaveText('Речення 5 / 12');
  });

  test('the same selection doesn\'t start again; another one does', async ({ reader, page }) => {
    await reader.open('blog');
    await pick(page, 2);
    await reader.runBookmarklet();
    await page.keyboard.press('ArrowRight');
    await expect(reader.counter).toHaveText('Речення 2 / 3');
    await reader.runBookmarklet();
    await expect(reader.counter).toHaveText('Речення 2 / 3');
    await page.keyboard.press('h');
    await page.keyboard.press('h');
    await expect(reader.counter).toHaveText('Речення 2 / 3');

    await pick(page, 1);
    await reader.runBookmarklet();
    await expect(reader.counter).toHaveText(/^Речення 1 \//);
    expect(await reader.sentences()).toEqual(expect.arrayContaining(OTHER));
  });

  const EXPAND = {
    chip: (page: Page) => page.locator('#flr-mini .flr-mini-open').click(),
    H: (page: Page) => page.keyboard.press('h'),
  };
  const PHRASE = 'You no longer need explicit waits';

  for (const way of ['chip', 'H'] as const) {
    test(`expanding with ${way} keeps the article and its sentence; the bookmarklet then reads the phrase selected meanwhile`, async ({ reader, page }) => {
      await reader.open('blog');
      await reader.runBookmarklet();
      const article = await reader.sentences();
      for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowRight');
      await page.keyboard.press('h');
      await expect(reader.panel).toBeHidden();
      await reader.dragOver(PHRASE);
      await expect(reader.popup).toContainText('[uk] ' + PHRASE);

      await EXPAND[way](page);
      await expect(reader.panel).toBeVisible();
      await expect(reader.popup).toBeHidden();
      await expect(reader.counter).toHaveText('Речення 3 / 12');
      await expect(reader.sentence(2)).toHaveClass(/flr-cur/);
      expect(await reader.sentences()).toEqual(article);

      await reader.runBookmarklet();
      await expect(reader.counter).toHaveText('Речення 1 / 1');
      expect(await reader.sentences()).toEqual([PHRASE]);
    });

    test(`expanding with ${way} after the page has changed reads the new page, not the selection`, async ({ reader, page }) => {
      await reader.open('blog');
      await reader.runBookmarklet();
      const article = await reader.sentences();
      for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowRight');
      await page.keyboard.press('h');
      await page.evaluate(() => history.pushState({}, '', '/why-playwright-2'));
      await reader.dragOver(PHRASE);
      await EXPAND[way](page);
      await expect(reader.counter).toHaveText('Речення 1 / 12');
      expect(await reader.sentences()).toEqual(article);

      await reader.runBookmarklet();
      expect(await reader.sentences()).toEqual([PHRASE]);
    });
  }

  test('a word or a short phrase selected, or nothing: the article goes on', async ({ reader, page }) => {
    await reader.open('blog');
    await reader.runBookmarklet();
    await page.keyboard.press('ArrowRight');
    await reader.dragOver('auto-waiting feature');
    await reader.runBookmarklet();
    await expect(reader.counter).toHaveText('Речення 2 / 12');
  });

  test('the panel\'s and the popup\'s own text is never read as a selection', async ({ reader, page }) => {
    await reader.open('blog');
    await reader.runBookmarklet();
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
    await reader.text.evaluate(el => getSelection()!.selectAllChildren(el));
    expect(await page.evaluate(() => getSelection()!.toString().length)).toBeGreaterThan(30);
    await reader.runBookmarklet();
    await expect(reader.counter).toHaveText('Речення 7 / 12');

    await reader.dblclickWord('feature');
    await expect(reader.popup).toContainText('[uk] feature');
    await reader.popup.evaluate(el => getSelection()!.selectAllChildren(el));
    await reader.runBookmarklet();
    await expect(reader.counter).toHaveText('Речення 7 / 12');

    // the whole page (Ctrl+A) holds the panel too: only the page's part is read, and the shortcuts still work
    await page.keyboard.press('ControlOrMeta+a');
    await reader.runBookmarklet();
    await expect(reader.counter).toHaveText(/^Речення 1 \//);
    const all = (await reader.sentences()).join(' ');
    expect(all).toContain('The auto-waiting feature is a game changer.');
    expect(all).not.toMatch(/Речення|Слухати|Налаштування/);
    await page.keyboard.press('ArrowRight');
    await expect(reader.counter).toHaveText(/^Речення 2 \//);
  });

  test('text copied from the page and read «З буфера» isn\'t replaced by its own selection', async ({ reader, page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await reader.open('blog');
    await reader.runBookmarklet();
    await pick(page, 2);
    await page.evaluate(t => navigator.clipboard.writeText(t), PICKED.join(' '));
    await page.keyboard.press('c');
    await expect(reader.counter).toHaveText('Речення 1 / 3 (з буфера)');
    await page.keyboard.press('ArrowRight');
    await reader.runBookmarklet();
    await expect(reader.counter).toHaveText('Речення 2 / 3 (з буфера)');
  });
});
