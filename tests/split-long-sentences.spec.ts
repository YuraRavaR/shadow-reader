import { test, expect, type Reader } from './helpers/fixtures';
import type { Page } from '@playwright/test';

const LONG = 'When the last train finally left the station, most of the tired passengers were already asleep, and the old ' +
  'conductor walked slowly from one carriage to the next, humming a song that nobody knew.';
const PARTS = [
  'When the last train finally left the station, most of the tired passengers were already asleep,',
  'and the old conductor walked slowly from one carriage to the next, humming a song that nobody knew.',
];
const NUMBERS = 'The company had sold more than 1,000,000 tickets by 10:30 in the morning of the very first day of that long ' +
  'and busy winter season without any trouble.';
const EXACTLY_120 = 'The driver knew every bridge and every tunnel on the way, and he could have steered that night train with his eyes shut.';
const SHORT_ENDS = 'Well, yes, of course, the people who had been waiting on the cold platform since the early afternoon were not ' +
  'at all happy about it, sadly.';
const WHOLE = [
  'The last train', 'It was late.', LONG, 'Then it began to rain.', NUMBERS, EXACTLY_120,
  EXACTLY_120.replace('his', 'both'), SHORT_ENDS,
  '“Nobody had told us that the last train would be so late,” said the woman with the red suitcase – she had come from the north – and she sat down again.',
  'Anna: We waited for more than an hour at the little station, and when the train came at last there were no free seats left in any of the carriages.',
];
const SPLIT = [
  'The last train', 'It was late.', ...PARTS, 'Then it began to rain.', NUMBERS, EXACTLY_120,
  'The driver knew every bridge and every tunnel on the way,', 'and he could have steered that night train with both eyes shut.',
  'Well, yes, of course,', 'the people who had been waiting on the cold platform since the early afternoon were not at all happy about it, sadly.',
  '“Nobody had told us that the last train would be so late,”',
  'said the woman with the red suitcase – she had come from the north – and she sat down again.',
  'Anna: We waited for more than an hour at the little station,',
  'and when the train came at last there were no free seats left in any of the carriages.',
];

const box = (reader: Reader) => reader.panel.getByRole('switch', { name: 'Ділити довгі речення' });
/** Flips «Ділити довгі речення» in «Налаштування», as a user would. */
async function toggle(reader: Reader) {
  await reader.openSettings();
  await box(reader).click();
}
/** The text highlighted on the page, on one line. */
const highlighted = (page: Page) => page.locator('.flr-cur').evaluateAll(els => els.map(e => e.textContent).join('').replace(/\s+/g, ' ').trim());
const right = async (page: Page, times: number) => { for (let i = 0; i < times; i++) await page.keyboard.press('ArrowRight'); };

test.describe('«Ділити довгі речення»', () => {
  test.beforeEach(async ({ reader }) => {
    await reader.open('long');
    await reader.runBookmarklet();
  });

  test('off by default; on: a sentence over 120 characters is split at its punctuation, and the choice is remembered', async ({ reader }) => {
    expect(await reader.sentences()).toEqual(WHOLE);
    await reader.openSettings();
    await expect(box(reader)).not.toBeChecked();

    await toggle(reader);
    await expect(box(reader)).toBeChecked();
    await expect(box(reader)).toHaveClass(/flr-on/);
    expect(await reader.sentences()).toEqual(SPLIT);
    await expect(reader.counter).toHaveText(`Речення 1 / ${SPLIT.length}`);

    await reader.open('long');
    await reader.runBookmarklet();
    expect(await reader.sentences()).toEqual(SPLIT);
    await reader.openSettings();
    await expect(box(reader)).toBeChecked();
  });

  test('every part is highlighted alone; the page keeps its text, layout, links and formatting, on and off', async ({ reader, page }) => {
    // the article's text and the size of every block (a flex container among them)
    const look = () => page.locator('article').evaluate(a => ({
      text: (a as HTMLElement).innerText,
      boxes: [...a.children].map(e => { const b = e.getBoundingClientRect(); return [b.width, b.height]; }),
    }));
    const markup = () => page.locator('article').evaluate(a => {
      const copy = a.cloneNode(true) as Element;
      copy.querySelectorAll('.flr-s').forEach(e => { e.className = 'flr-s'; });
      return copy.innerHTML;
    });
    const before = await look(), html = await markup();
    await toggle(reader);
    expect(await look()).toEqual(before);
    for (const text of SPLIT) {
      // the footnote marker is highlighted with its part, though it isn't in its text
      expect((await highlighted(page)).replace('[1]', '').replace('Anna:We', 'Anna: We')).toBe(text);
      await page.keyboard.press('ArrowRight');
    }
    await expect(page.locator('article b').first()).toHaveText('already asleep, and the old');
    await page.getByRole('link', { name: 'most of the tired passengers' }).click();
    await expect(page).toHaveURL(/#night$/);
    await page.getByRole('link', { name: '[1]' }).click();
    await expect(page).toHaveURL(/#n1$/);

    await toggle(reader);
    expect(await reader.sentences()).toEqual(WHOLE);
    expect(await look()).toEqual(before);
    expect(await markup()).toBe(html);
  });

  test('switching stays on the same sentence, and the saved position is the sentence, as in earlier versions', async ({ reader, page }) => {
    const saved = () => page.evaluate(() => localStorage.getItem('flr-pos:' + location.pathname));
    await page.evaluate(() => localStorage.setItem('flr-pos:' + location.pathname, '6')); // as an earlier version saved it
    await page.evaluate(() => localStorage.setItem('flr-split', 'true'));
    await reader.open('long');
    await reader.runBookmarklet();
    await expect(reader.text).toHaveText(SPLIT[7]);

    await right(page, 1); // its second part
    await expect(reader.text).toHaveText(SPLIT[8]);
    expect(await saved()).toBe('6');
    await toggle(reader);
    await expect(reader.text).toHaveText(WHOLE[6]);
    await expect(reader.counter).toHaveText(`Речення 7 / ${WHOLE.length}`);
    await toggle(reader);
    await expect(reader.text).toHaveText(SPLIT[7]);
    await expect(reader.counter).toHaveText(`Речення 8 / ${SPLIT.length}`);

    await right(page, 1);
    await reader.open('long');
    await reader.runBookmarklet();
    await expect(reader.text).toHaveText(SPLIT[7]); // from the first part
    await right(page, 2);
    expect(await saved()).toBe('7');
  });

  test('switching stops playback and a recording, and the shortcuts keep working', async ({ reader, page }) => {
    await page.evaluate(() => {
      const w = window as any;
      Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => ({ getTracks: () => [{ stop() { w.__micOff = true; } }] }) } });
      w.MediaRecorder = class { state = 'inactive'; start() { this.state = 'recording'; } stop() { this.state = 'inactive'; } };
    });
    await page.keyboard.press('a');
    await right(page, 2);
    await expect(reader.state).toContainText('твоя черга');
    await toggle(reader);
    await expect(reader.button('play')).toHaveText('▶ Слухати');
    await page.waitForTimeout(1500); // auto-pause would have moved on
    expect((await reader.spoken()).at(-1)).toBe(LONG);
    await page.keyboard.press('a');

    await page.keyboard.press('m');
    await expect(reader.state).toContainText('йде запис');
    await toggle(reader);
    await expect(reader.state).not.toContainText('йде запис');
    expect(await page.evaluate(() => (window as any).__micOff)).toBe(true);
  });

  test('a click, «Спершу повільно» and auto-pause work part by part, up to the end of the text', async ({ reader, page }) => {
    await toggle(reader);
    await page.locator('.flr-s', { hasText: 'conductor walked slowly' }).click();
    await expect.poll(() => reader.spoken()).toEqual([PARTS[1]]);
    await page.locator('.flr-s', { hasText: 'When the last train finally' }).click();
    await expect.poll(() => reader.spoken()).toEqual([PARTS[1], PARTS[0]]);
    await expect(reader.button('play')).toHaveText('▶ Слухати');
    await page.keyboard.press('s');
    await page.keyboard.press('a');
    await page.keyboard.press('Space');
    await expect.poll(async () => (await reader.utterances()).slice(2).map(u => [u.text, u.rate]), { timeout: 8000 })
      .toEqual([[PARTS[0], 0.7], [PARTS[0], 0.9], [PARTS[1], 0.7], [PARTS[1], 0.9]]);
    await page.keyboard.press('a');
    await page.keyboard.press('n');
    await right(page, SPLIT.length);
    await expect(reader.panel.locator('.flr-note')).toHaveText('Кінець тексту');
    await expect(reader.text).toHaveText(SPLIT.at(-1)!);
  });

  test('T translates the whole sentence, asked for once; after a failure another part asks again', async ({ reader, page }) => {
    await toggle(reader);
    await page.keyboard.press('n');
    await right(page, 2);
    await page.keyboard.press('t');
    await expect(reader.translation).toHaveText('[uk] ' + LONG);
    await right(page, 1);
    await expect(reader.text).toHaveText(PARTS[1]);
    await expect(reader.translation).toHaveText('[uk] ' + LONG);
    await toggle(reader);
    await expect(reader.translation).toHaveText('[uk] ' + LONG);
    expect((await reader.translations()).map(t => t.text)).toEqual([LONG]);

    await toggle(reader);
    await page.evaluate(() => { (window as any).__translationDown = true; });
    await right(page, 5); // the first part of the sentence with "his"/"both eyes shut"
    await expect(reader.text).toHaveText(SPLIT[7]);
    await expect(reader.translation).toContainText('Не вдалося перекласти');
    await page.evaluate(() => { (window as any).__translationDown = false; });
    await right(page, 1);
    await expect(reader.translation).toHaveText('[uk] ' + WHOLE[6]);
  });

  test('a word from a part is saved with the whole sentence, from the page and from the panel', async ({ reader, page }) => {
    await toggle(reader);
    await page.keyboard.press('n');
    await right(page, 3);
    const contexts = () => page.evaluate(() => JSON.parse(localStorage.getItem('flr-words') ?? '[]').map((w: any) => [w.w, w.ctx]));
    await reader.dblclickWord('conductor');
    await reader.popup.locator('.flr-save').click();
    await reader.dblclickPanelWord('humming', '.flr-text');
    await reader.popup.locator('.flr-save').click();
    expect(await contexts()).toEqual([['conductor', LONG], ['humming', LONG]]);
  });

  test('«Без тексту» and «Диктант» work with the part', async ({ reader, page }) => {
    await toggle(reader);
    await page.keyboard.press('n');
    await right(page, 2);
    await reader.setMode('Без тексту');
    await page.keyboard.press('v');
    await expect(reader.text).toHaveText(PARTS[0]);
    expect(await reader.readable(2)).toBe(true);
    expect(await reader.readable(3)).toBe(false);
    await right(page, 1);
    await expect(reader.text).toHaveText('🙈 Текст приховано');

    await reader.setMode('Диктант'); // plays the part
    await expect.poll(() => reader.spoken()).toEqual([PARTS[1]]);
    await expect(reader.dictation).toBeFocused();
    await page.keyboard.type(PARTS[1]);
    await page.keyboard.press('Enter');
    await expect(reader.original).toHaveText(PARTS[1]);
    expect((await reader.result()).every(w => w.startsWith('ok:'))).toBe(true);

    await toggle(reader); // another text to write down: the check is gone
    await expect(reader.dictation).toHaveValue('');
    await expect(reader.dictation).toBeFocused();
    await expect(reader.original).toBeHidden();
  });

  test('a selection is split too, and switching keeps it', async ({ reader, page }) => {
    await page.locator('article p').nth(3).selectText();
    await reader.clickBookmarklet();
    await expect(reader.counter).toHaveText('Речення 1 / 1');
    await toggle(reader);
    expect(await reader.sentences()).toEqual(SPLIT.slice(7, 9));
    await right(page, 1);
    await toggle(reader);
    expect(await reader.sentences()).toEqual([WHOLE[6]]);
    await expect(reader.text).toHaveText(WHOLE[6]);
  });

  test('a page found by the wider search is not read again and again while its long sentences are split', async ({ reader, page }) => {
    await page.evaluate(() => {
      localStorage.setItem('flr-split', 'true');
      document.querySelectorAll('article p').forEach(p => { const d = document.createElement('div'); d.innerHTML = p.innerHTML; p.replaceWith(d); });
      document.querySelectorAll('.flr-s').forEach(s => s.replaceWith(...s.childNodes));
      document.querySelector('h1')!.removeAttribute('data-flr-done');
      (window as any).__flr.close();
      delete (window as any).__flr;
      document.querySelectorAll('#flr-panel,#flr-mini,#flr-pop').forEach(e => e.remove());
    });
    await reader.runBookmarklet();
    expect(await reader.sentences()).toEqual(SPLIT);
    // a change of the page has it read again, once; the reading itself changes nothing
    const changes = await page.evaluate(async () => {
      let n = 0;
      new MutationObserver(recs => { n += recs.length; }).observe(document.querySelector('article')!, { childList: true, subtree: true });
      document.body.append(document.createElement('hr'));
      await new Promise(r => setTimeout(r, 1200));
      return n;
    });
    expect(changes).toBe(0);
    expect(await reader.sentences()).toEqual(SPLIT);
  });
});

test.describe('«Ділити довгі речення»: text from the clipboard', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });
  const read = async (reader: Reader, text: string) => {
    await reader.page.evaluate(t => navigator.clipboard.writeText(t), text);
    await reader.button('clip').click();
    await expect.poll(async () => (await reader.sentences()).join(' ')).toBe(text.replace(/\[\d\]/g, ''));
    return reader.sentences();
  };

  test('is split too, and switching keeps it', async ({ reader, page }) => {
    await reader.open('blog');
    await reader.runBookmarklet();
    await toggle(reader);
    expect(await read(reader, `Hello there. ${LONG}`)).toEqual(['Hello there.', ...PARTS]);
    await expect(reader.counter).toHaveText('Речення 1 / 3 (з буфера)');
    await right(page, 2);
    await toggle(reader);
    await expect(reader.text).toHaveText(LONG);
    await expect(reader.counter).toHaveText('Речення 2 / 2 (з буфера)');
  });

  test('where a sentence is cut', async ({ reader }) => {
    await reader.open('blog');
    await reader.runBookmarklet();
    await toggle(reader);
    /** Reads a sentence given as its expected parts, joined with spaces. */
    const cut = async (...parts: string[]) => expect(await read(reader, parts.join(' '))).toEqual(parts.map(p => p.replace('[1]', '')));
    const rest = 'the people of the village used to meet there every Sunday evening to sing and to dance until late.';
    // each kind of punctuation, also with a footnote marker or a closing quote after it
    await cut('The old station had been closed for many years;', rest);
    await cut('The old station had been closed for many years:', rest);
    await cut('The old station had been closed for many years,[1]', rest);
    await cut('The old station had been closed for many years —', rest);
    await cut('The old station had been closed for many years–', rest);
    await cut('The old station had been closed for many years -', rest);
    await cut('‘The old station had been closed for many years,’', rest);
    // not without a space after it, not at a hyphen
    await cut('The old station had been closed for many years—the well-known people of the village used to meet there at 10:30 every Sunday evening to sing.');
    // not where a part would have fewer than 4 words: a dash alone isn't a word
    await cut('In the end – the people of the village used to meet at the old station every Sunday evening to sing and to dance until very late.');
    // as few parts as possible, as even as possible, none over 120 characters
    await cut('They packed the bread and the cheese, they filled all the bottles with water,',
      'they locked the door of the small house, and they walked down to the station.');
    await cut('They packed the bread and the cheese, they filled all the bottles with water from the well,',
      'they locked the door of the small house, they walked down to the station in the rain,',
      'they bought two tickets to the north, and they waited there for the train to come.');
  });
});
