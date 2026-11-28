import { test, expect } from './helpers/fixtures';

test.describe('Finding the main text', () => {
  test('Fabulang: only the story, split into sentences', async ({ reader }) => {
    await reader.open('fabulang');
    await reader.runBookmarklet();
    expect(await reader.sentences()).toEqual([
      '"I\'d love to work there," Alan whispered.',
      '"But I never do well at interviews."',
      '"Just be confident!" said Alan\'s mum.',
      'Alan rang the bell outside the tall office building.',
      "The sign above the bell said 'Super Software Ltd'.",
      'Tanya held out her hand.',
      '"You admitted that you made a mistake.',
      'So can I."',
    ]);
  });

  test('blog: article only — no menu, sidebar, comments, footer or code blocks', async ({ reader }) => {
    await reader.open('blog');
    await reader.runBookmarklet();
    const sentences = await reader.sentences();
    expect(sentences).toEqual([
      'Why Playwright beats Selenium',
      'By John, 5 min read',
      'I have used Selenium for years.',
      'It was fine, but flaky tests were a daily pain.',
      'Then I tried Playwright.',
      'The auto-waiting feature is a game changer.',
      'You no longer need explicit waits, e.g. sleeps or polling loops!',
      "Isn't that great?",
      'Getting started',
      'Install it with npm init playwright and run your first test.',
      'Fast and reliable execution.',
      'Built-in tracing, which helps debugging.',
    ]);
  });

  test('docs: headings, inline code and nested lists; sidebar and <pre> skipped', async ({ reader }) => {
    await reader.open('docs');
    await reader.runBookmarklet();
    expect(await reader.sentences()).toEqual([
      'Locators',
      'Locators are the central piece of auto-waiting and retry-ability.',
      'In a nutshell, locators represent a way to find element(s) on the page at any moment.',
      'Use page.getByRole() to locate by explicit and implicit accessibility attributes.',
      'See the ARIA roles section for details.',
      'Quick guide',
      'Prefer user-facing attributes.',
      'They are resilient to DOM changes.',
      'Text content is a good example.',
      'Avoid CSS selectors tied to implementation.',
    ]);
  });

  test('page markup is preserved: same text, links and inline code', async ({ reader, page }) => {
    await reader.open('blog');
    const snapshot = () => page.evaluate(() => {
      const a = document.querySelector('article')!;
      return { text: a.innerText, links: a.querySelectorAll('a').length, code: a.querySelectorAll('code').length };
    });
    const before = await snapshot();
    await reader.runBookmarklet();
    expect(await snapshot()).toEqual(before);
  });

  test('selected text is read instead of the whole page', async ({ reader, page }) => {
    await reader.open('blog');
    await page.evaluate(() => {
      const p = document.querySelectorAll('article p')[2];
      getSelection()!.selectAllChildren(p);
    });
    await reader.runBookmarklet();
    expect(await reader.sentences()).toEqual([
      'The auto-waiting feature is a game changer.',
      'You no longer need explicit waits, e.g. sleeps or polling loops!',
      "Isn't that great?",
    ]);
  });
});
