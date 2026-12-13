import { test, expect, type Reader } from './helpers/fixtures';
import type { Page } from '@playwright/test';

// the `fabulang` story: 8 sentences
const LAST = 'So can I."';
const BEFORE_LAST = '"You admitted that you made a mistake.';
const END = 'Кінець тексту';

const note = (reader: Reader) => reader.panel.locator('.flr-note');
/** Goes to the last sentence with a click and waits until it has been spoken. */
async function toLast(reader: Reader) {
  await reader.sentence(7).click();
  await expect(reader.counter).toHaveText('Речення 8 / 8');
  await expect.poll(async () => (await reader.spoken()).at(-1)).toBe(LAST);
  await expect(reader.state).toContainText('повтори');
}
/** Nothing more is spoken: the app hands an utterance to the speech engine 60 ms after queuing it, so wait longer. */
async function nothingSpokenAfter(reader: Reader, page: Page, count: number) {
  await page.waitForTimeout(400);
  expect(await reader.spoken()).toHaveLength(count);
}

test.describe('The end of the text', () => {
  test.beforeEach(async ({ reader }) => {
    await reader.open('fabulang');
    await reader.runBookmarklet();
    expect((await reader.sentences()).at(-1)).toBe(LAST);
  });

  test('→ on the last sentence says the text has ended and speaks nothing', async ({ reader, page }) => {
    await toLast(reader);
    await expect(note(reader)).toBeHidden();
    const count = (await reader.spoken()).length;

    await page.keyboard.press('ArrowRight');
    await expect(note(reader)).toHaveText(END);
    await expect(note(reader)).toBeVisible();
    await expect(reader.counter).toHaveText('Речення 8 / 8');
    await nothingSpokenAfter(reader, page, count);
  });

  test('⏭ on the last sentence does the same', async ({ reader, page }) => {
    await toLast(reader);
    const count = (await reader.spoken()).length;

    await reader.button('next').click();
    await expect(note(reader)).toHaveText(END);
    await expect(reader.counter).toHaveText('Речення 8 / 8');
    await nothingSpokenAfter(reader, page, count);
  });

  test('← after the end moves back as before and the note goes away', async ({ reader, page }) => {
    await toLast(reader);
    await page.keyboard.press('ArrowRight');
    await expect(note(reader)).toHaveText(END);

    await page.keyboard.press('ArrowLeft');
    await expect(reader.counter).toHaveText('Речення 7 / 8');
    await expect(note(reader)).toBeHidden();
    await expect.poll(async () => (await reader.spoken()).at(-1)).toBe(BEFORE_LAST);
  });

  test('⏮ and a click on a sentence after the end work too, and the note goes away', async ({ reader, page }) => {
    await toLast(reader);
    await reader.button('next').click();
    await expect(note(reader)).toHaveText(END);
    await reader.button('prev').click();
    await expect(reader.counter).toHaveText('Речення 7 / 8');
    await expect(note(reader)).toBeHidden();

    await toLast(reader);
    await page.keyboard.press('ArrowRight');
    await expect(note(reader)).toHaveText(END);
    await reader.sentence(3).click();
    await expect(reader.counter).toHaveText('Речення 4 / 8');
    await expect(note(reader)).toBeHidden();
    await expect.poll(async () => (await reader.spoken()).at(-1)).toBe('Alan rang the bell outside the tall office building.');
  });

  test('«Без тексту»: → on the last sentence says the text has ended', async ({ reader, page }) => {
    await reader.setMode('Без тексту');
    await reader.button('settings').click(); // close «Налаштування»
    await toLast(reader);
    await page.keyboard.press('v');
    await expect(reader.text).toHaveText(LAST);
    const count = (await reader.spoken()).length;

    await page.keyboard.press('ArrowRight');
    await expect(note(reader)).toHaveText(END);
    await nothingSpokenAfter(reader, page, count);
  });

  test('«Диктант»: Enter to check, then Enter again on the last sentence says the text has ended', async ({ reader, page }) => {
    await reader.setMode('Диктант');
    await reader.dictation.press('Escape');
    await toLast(reader);
    await reader.dictation.fill('so can I');
    await reader.dictation.press('Enter');
    await expect(reader.original).toHaveText(LAST);
    const count = (await reader.spoken()).length;

    await reader.dictation.press('Enter');
    await expect(note(reader)).toHaveText(END);
    await expect(reader.counter).toHaveText('Речення 8 / 8');
    await expect(reader.original).toHaveText(LAST); // the result stays
    await nothingSpokenAfter(reader, page, count);
  });

  test('auto-pause stops after the last sentence and says the text has ended', async ({ reader, page }) => {
    await page.keyboard.press('a');
    await expect(reader.button('auto')).toHaveClass(/flr-on/);
    await reader.sentence(6).click();
    await expect.poll(async () => (await reader.spoken()).at(-1), { timeout: 5000 }).toBe(LAST);
    await expect(note(reader)).toHaveText(END, { timeout: 3000 });
    await expect(reader.state).toContainText('повтори');
    await expect(reader.counter).toHaveText('Речення 8 / 8');

    await page.keyboard.press('ArrowLeft');
    await expect(note(reader)).toBeHidden();
  });
});

test.describe('The end of a text read «З буфера»', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  test('→ on its last sentence says the text has ended; ← goes back and the note goes away', async ({ reader, page }) => {
    await reader.open('blog');
    await reader.runBookmarklet();
    await page.evaluate(() => navigator.clipboard.writeText('One copied sentence. And another one!'));
    await page.keyboard.press('c');
    await expect(reader.counter).toHaveText('Речення 1 / 2 (з буфера)');

    await page.keyboard.press('ArrowRight');
    await expect(reader.counter).toHaveText('Речення 2 / 2 (з буфера)');
    await expect.poll(async () => (await reader.spoken()).at(-1)).toBe('And another one!');
    await expect(reader.state).toContainText('повтори');
    const count = (await reader.spoken()).length;

    await page.keyboard.press('ArrowRight');
    await expect(note(reader)).toHaveText(END);
    await expect(reader.counter).toHaveText('Речення 2 / 2 (з буфера)');
    await nothingSpokenAfter(reader, page, count);

    await page.keyboard.press('ArrowLeft');
    await expect(reader.counter).toHaveText('Речення 1 / 2 (з буфера)');
    await expect(note(reader)).toBeHidden();
    await expect.poll(async () => (await reader.spoken()).at(-1)).toBe('One copied sentence.');
  });
});

test.describe('The end of the text and a page that changes', () => {
  test('the note goes away while the panel looks for the new text', async ({ reader, page }) => {
    await reader.open('spa');
    await reader.runBookmarklet();
    const n = (await reader.sentences()).length;
    await reader.sentence(n - 1).click();
    await expect(reader.counter).toHaveText(`Речення ${n} / ${n}`);
    await page.keyboard.press('ArrowRight');
    await expect(note(reader)).toHaveText(END);

    await page.locator('nav').getByText('Two', { exact: true }).click();
    await expect(reader.counter).toHaveText('Шукаю текст…');
    await expect(note(reader)).toBeHidden();
    await expect(reader.counter).toHaveText(/^Речення 1 \/ \d+$/);
    await expect(note(reader)).toBeHidden();
  });
});
