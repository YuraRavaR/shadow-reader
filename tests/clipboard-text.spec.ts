import { test, expect, FRAME_URL, type Reader } from './helpers/fixtures';
import type { Page } from '@playwright/test';

const OBJECTIVE = [
  "Prove that the citation of a shapefile asset shows the asset's features on a map.",
  'It must not try to preview the uploaded zip.',
];
const NOTE = 'У буфері немає тексту — скопіюй (Ctrl+C) і спробуй ще';

const copy = (page: Page, text: string) => page.evaluate(t => navigator.clipboard.writeText(t), text);
const pasteField = (reader: Reader) => reader.panel.locator('.flr-paste');
const note = (reader: Reader) => reader.panel.locator('.flr-note');
/** Makes navigator.clipboard.readText fail as when the permission is refused (or restores it). */
const refuseClipboard = (page: Page, refuse = true) => page.evaluate(refuse => {
  const c = navigator.clipboard as any;
  if (refuse) c.readText = () => Promise.reject(new DOMException('Read permission denied.', 'NotAllowedError'));
  else delete c.readText;
}, refuse);
/** A Ctrl+V into the paste field, carrying `text` as the clipboard's plain text. */
const pasteInto = (reader: Reader, text: string) => pasteField(reader).evaluate((el, t) => {
  const data = new DataTransfer(); data.setData('text/plain', t);
  el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
}, text);

test.describe('Text from the clipboard', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  test("text in another site's iframe: copied there, read from the clipboard with «З буфера»", async ({ reader, page }) => {
    await reader.open('framed');
    await reader.runBookmarklet();
    await expect(reader.counter).toHaveText('Текст не знайдено');
    await expect(reader.text).toHaveText('Скопіюй текст (Ctrl+C) і натисни «З буфера» (C).');
    await expect(reader.keysHint).toContainText('C — текст з буфера');

    // the user selects the text in the frame and presses Ctrl+C there. Headless Chromium doesn't carry a copy made in a
    // cross-origin frame to the clipboard the page reads, so the test puts the frame's selection there itself.
    await page.frameLocator('#app').locator('#objective').selectText();
    const frame = page.frames().find(f => f.url() === FRAME_URL)!;
    await copy(page, await frame.evaluate(() => getSelection()!.toString()));
    await reader.button('clip').click();

    await expect(reader.counter).toHaveText('Речення 1 / 2 (з буфера)');
    await expect(reader.text).toHaveText(OBJECTIVE[0]);
    expect(await reader.sentences()).toEqual(OBJECTIVE);
    await page.keyboard.press(' ');
    await expect.poll(() => reader.spoken()).toEqual([OBJECTIVE[0]]);
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => reader.spoken()).toEqual(OBJECTIVE);
    await expect(reader.counter).toHaveText('Речення 2 / 2 (з буфера)');
  });

  test('C and the Ukrainian с read the clipboard; the new text replaces the current one', async ({ reader, page }) => {
    await reader.open('blog');
    await reader.runBookmarklet();
    await expect(reader.counter).toHaveText(/^Речення 1 \/ \d+$/);

    await copy(page, 'One copied sentence. And another one!\nA third, on its own line');
    await page.keyboard.press('c');
    await expect(reader.counter).toHaveText('Речення 1 / 3 (з буфера)');
    expect(await reader.sentences()).toEqual(['One copied sentence.', 'And another one!', 'A third, on its own line']);
    await expect(page.locator('.flr-s.flr-cur')).toHaveCount(0); // nothing on the page is highlighted

    await copy(page, 'Something else entirely.');
    await reader.pressUkrainian('с', 'KeyC');
    await expect(reader.counter).toHaveText('Речення 1 / 1 (з буфера)');
    expect(await reader.sentences()).toEqual(['Something else entirely.']);
  });

  test('when reading the clipboard fails, a field takes a Ctrl+V; Esc hides it', async ({ reader, page }) => {
    await reader.open('framed');
    await reader.runBookmarklet();
    await refuseClipboard(page);

    await reader.button('clip').click();
    await expect(pasteField(reader)).toBeVisible();
    await expect(pasteField(reader)).toBeFocused();
    await expect(pasteField(reader)).toHaveAttribute('placeholder', 'Встав текст: Ctrl+V');
    await pasteInto(reader, OBJECTIVE.join(' '));
    await expect(pasteField(reader)).toBeHidden();
    await expect(reader.counter).toHaveText('Речення 1 / 2 (з буфера)');

    await reader.button('clip').click();
    await expect(pasteField(reader)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(pasteField(reader)).toBeHidden();
    await expect(reader.panel).toBeVisible();
    await expect(reader.text).toHaveText(OBJECTIVE[0]);

    // the next «З буфера» tries the clipboard again first
    await refuseClipboard(page, false);
    await copy(page, 'Allowed now.');
    await reader.button('clip').click();
    await expect(reader.text).toHaveText('Allowed now.');
    await expect(pasteField(reader)).toBeHidden();
  });

  test('a clipboard without letters keeps the current text and says so', async ({ reader, page }) => {
    await reader.open('blog');
    await reader.runBookmarklet();
    const before = await reader.sentences();

    for (const text of ['', '12 345 — 6.7']) {
      await copy(page, text);
      await page.keyboard.press('c');
      await expect(note(reader)).toHaveText(NOTE);
      expect(await reader.sentences()).toEqual(before);
      await expect(reader.counter).toHaveText(`Речення 1 / ${before.length}`);
    }
    await page.keyboard.press(' '); // the message goes away with the next sentence played
    await expect(note(reader)).toBeHidden();
  });

  test('clipboard text starts at 1, keeps the page position, survives reopening and goes on a URL change', async ({ reader, page }) => {
    await reader.open('blog');
    await reader.runBookmarklet();
    const pageSentences = await reader.sentences();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(reader.counter).toHaveText(`Речення 3 / ${pageSentences.length}`);
    const savedPos = () => page.evaluate(() => localStorage.getItem('flr-pos:/why-playwright'));
    expect(await savedPos()).toBe('2');

    await copy(page, 'First copied. Second copied.');
    await page.keyboard.press('c');
    await expect(reader.counter).toHaveText('Речення 1 / 2 (з буфера)');
    await page.keyboard.press('ArrowRight');
    await expect(reader.counter).toHaveText('Речення 2 / 2 (з буфера)');
    expect(await savedPos()).toBe('2');
    await expect.poll(async () => (await reader.spoken()).at(-1)).toBe('Second copied.');

    // a click on a sentence of the page doesn't play it: it isn't part of the text now
    const said = (await reader.spoken()).length;
    await reader.sentence(0).click();
    await page.waitForTimeout(400);
    expect((await reader.spoken()).length).toBe(said);

    await reader.panel.locator('.flr-x').click();
    await reader.runBookmarklet();
    await expect(reader.counter).toHaveText('Речення 2 / 2 (з буфера)');

    await reader.panel.locator('.flr-x').click();
    await page.evaluate(() => history.pushState({}, '', '/why-playwright-2'));
    await reader.runBookmarklet();
    await expect(reader.counter).toHaveText(`Речення 1 / ${pageSentences.length}`);
    expect(await reader.sentences()).toEqual(pageSentences);
  });
});

test.describe('Selection inside form fields', () => {
  const FIELD_TEXT = 'Sunny mornings make everyone happy. The park was full of people walking their dogs.';

  test('a selection in a textarea is read; a word there opens the popup under the field with its sentence', async ({ reader, page }) => {
    await reader.open('blog');
    const field = page.locator('form textarea');
    await field.evaluate((el: HTMLTextAreaElement) => { el.style.width = '640px'; el.rows = 3; });
    await field.fill(FIELD_TEXT);
    await field.evaluate((el: HTMLTextAreaElement) => { el.focus(); el.select(); });
    await reader.runBookmarklet();
    expect(await reader.sentences()).toEqual(['Sunny mornings make everyone happy.', 'The park was full of people walking their dogs.']);

    await field.dblclick({ position: { x: 12, y: 8 } });
    await expect(reader.popup).toBeVisible();
    await expect(reader.popup.locator('.flr-pop-h b')).toHaveText('Sunny');
    const f = (await field.boundingBox())!, p = (await reader.popup.boundingBox())!;
    expect(p.y >= f.y + f.height || p.y + p.height <= f.y, 'popup above or below the field').toBe(true);
    expect(p.x < f.x + f.width && p.x + p.width > f.x, 'popup over the field horizontally').toBe(true);

    await reader.popup.locator('.flr-save').click();
    const words = await page.evaluate(() => JSON.parse(localStorage.getItem('flr-words') || '[]'));
    expect(words.map((w: { w: string; ctx: string }) => [w.w, w.ctx])).toEqual([['Sunny', 'Sunny mornings make everyone happy.']]);
  });

  test('a selection in a password field is neither read nor translated', async ({ reader, page }) => {
    await reader.open('blog');
    await reader.runBookmarklet();
    const pageSentences = await reader.sentences();
    await reader.panel.locator('.flr-x').click();

    await page.evaluate(() => {
      const pw = document.createElement('input');
      pw.type = 'password'; pw.id = 'pw'; pw.value = 'correct horse battery staple and a few more words';
      document.querySelector('form')!.appendChild(pw);
      pw.focus(); pw.select();
    });
    await reader.runBookmarklet();
    expect(await reader.sentences()).toEqual(pageSentences);

    await page.locator('#pw').dblclick({ position: { x: 10, y: 6 } });
    await page.waitForTimeout(300);
    await expect(reader.popup).toBeHidden();
  });
});
