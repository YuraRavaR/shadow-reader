import { test, expect, type Reader } from './helpers/fixtures';

// the article's paragraph as it is read, sentence by sentence, and as it is highlighted on the page
const SPOKEN = [
  'Language is a structured system of communication.',
  'Language can be vocalized as in speech, or manual as in sign.',
  'Human language capacity is represented in the brain.',
  'It is learned in early childhood.',
];
const SHOWN = [
  SPOKEN[0],
  'Language can be vocalized as in speech, or manual as in sign.[1]',
  'Human language capacity[2] is represented in the brain.[13][14]',
  SPOKEN[3],
];

test.describe('Footnote markers', () => {
  test.describe('in plain text', () => {
    test.beforeEach(async ({ reader }) => {
      await reader.open('blog');
      await reader.runBookmarklet();
    });
    const split = (reader: Reader, text: string) =>
      reader.page.evaluate(t => (window as any).__flr.splitSentences(t) as string[], text);

    test('a marker after the period stays with its sentence and is left out of its text', async ({ reader }) => {
      expect(await split(reader, 'This is one.[1] This is two.[2][3] Done.'))
        .toEqual(['This is one.', 'This is two.', 'Done.']);
      expect(await split(reader, 'Мова — це система знаків.[1] Вона служить для спілкування.[2][3]'))
        .toEqual(['Мова — це система знаків.', 'Вона служить для спілкування.']);
      expect(await split(reader, 'It differs by region.[note 1] It changes.')).toEqual(['It differs by region.', 'It changes.']);
    });

    test('a bracketed number after a space is text, not a marker', async ({ reader }) => {
      expect(await split(reader, 'Press [1] to start. Then wait.')).toEqual(['Press [1] to start.', 'Then wait.']);
      expect(await split(reader, 'Read items[0] first.')).toEqual(['Read items[0] first.']);
    });
  });

  test.describe('on a Wikipedia page', () => {
    test.beforeEach(async ({ reader }) => {
      await reader.open('wikipedia');
      await reader.runBookmarklet();
    });

    test('a marker stays with the sentence it follows; no sentence is only markers', async ({ reader }) => {
      const sentences = await reader.sentences();
      expect(sentences.slice(0, 5)).toEqual(['Language', ...SPOKEN]);
      expect(sentences.filter(s => /^[\s\[\]\d]*$/.test(s))).toEqual([]);
    });

    test('the marker is highlighted with its sentence, but not spoken', async ({ reader, page }) => {
      for (const i of [1, 2]) {
        await reader.sentence(i + 1).click();
        await expect.poll(async () => (await reader.spoken()).at(-1)).toBe(SPOKEN[i]);
        await expect.poll(async () => (await page.locator('.flr-cur').allTextContents()).join('')).toBe(SHOWN[i]);
      }
    });

    test('T translates the sentence without its markers', async ({ reader, page }) => {
      await reader.sentence(2).click();
      await page.keyboard.press('t');
      await expect(reader.translation).toHaveText(`[uk] ${SPOKEN[1]}`);
      await page.keyboard.press('ArrowRight');
      await expect(reader.translation).toHaveText(`[uk] ${SPOKEN[2]}`);
    });

    test('a click on a marker follows its link; the page read again still leaves markers out', async ({ reader, page }) => {
      await page.locator('#cite_ref-1 a').click();
      await expect(page).toHaveURL(/#cite_note-1$/);
      await page.waitForTimeout(400);
      expect(await reader.spoken()).toEqual([]);

      // the address changed, so reopening the panel reads the (already marked) page again
      await page.evaluate(() => { (window as any).__flr.close(); (window as any).__flr.open(); });
      expect((await reader.sentences()).slice(1, 5)).toEqual(SPOKEN);
    });
  });

  test.describe('in text from the clipboard', () => {
    test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

    test('«З буфера» splits and reads it as on the page', async ({ reader, page }) => {
      await reader.open('blog');
      await reader.runBookmarklet();
      await page.evaluate(t => navigator.clipboard.writeText(t), `${SHOWN[1]} ${SHOWN[2]}`);
      await reader.button('clip').click();
      await expect(reader.counter).toHaveText('Речення 1 / 2 (з буфера)');
      expect(await reader.sentences()).toEqual([SPOKEN[1], SPOKEN[2]]);
      await page.keyboard.press(' ');
      await expect.poll(() => reader.spoken()).toEqual([SPOKEN[1]]);
    });
  });
});
