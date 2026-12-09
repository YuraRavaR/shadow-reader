import { test, expect, type Reader } from './helpers/fixtures';
import type { Page } from '@playwright/test';

const CLIP = 'Prove that the citation shows the asset on a map. It must not preview the uploaded zip.';
const copy = (page: Page, text: string) => page.evaluate(t => navigator.clipboard.writeText(t), text);
const FIRST = '"I\'d love to work there," Alan whispered.';
const PROMPT = 'Додай ці слова й фрази в мою Anki-колоду English. Розпиши кожне з прикладами; речення, де я їх зустрів, — нижче.\n\n';

/** The popup is shown with a translation, above the word it translates and clear of the panel. */
async function shownAbove(reader: Reader, word: { y: number }) {
  await expect(reader.popup.locator('.flr-pop-main')).toBeVisible();
  const a = (await reader.popup.boundingBox())!, b = await reader.panelBox();
  const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  expect(overlap, `popup ${JSON.stringify(a)} and panel ${JSON.stringify(b)} overlap`).toBe(false);
  expect(a.y + a.height).toBeLessThanOrEqual(word.y);
}
/** No popup opens: given time for one to appear, it is still hidden. */
async function noPopup(reader: Reader) {
  await reader.page.waitForTimeout(300);
  await expect(reader.popup).toBeHidden();
}
/** Selects a phrase in the panel's sentence with the mouse, from its first letter to its last. */
async function selectPanelPhrase(reader: Reader, phrase: string) {
  const { from, to } = await reader.text.evaluate((el, p) => {
    const n = el.firstChild as Text, i = n.data.indexOf(p);
    if (i < 0) throw new Error(`"${p}" is not in the panel`);
    const at = (k: number) => { const r = document.createRange(); r.setStart(n, k); r.setEnd(n, k + 1); return r.getBoundingClientRect(); };
    const a = at(i), b = at(i + p.length - 1);
    return { from: { x: a.left + 1, y: a.top + a.height / 2 }, to: { x: b.right - 1, y: b.top + b.height / 2 } };
  }, phrase);
  await reader.page.mouse.move(from.x, from.y);
  await reader.page.mouse.down();
  await reader.page.mouse.move(to.x, to.y, { steps: 5 });
  await reader.page.mouse.up();
}
/** Saves the word the popup shows and checks the popup now says so. */
async function save(reader: Reader) {
  await reader.popup.locator('.flr-save').click();
  await expect(reader.popup.locator('.flr-save')).toHaveText('✓ У списку');
}
/** «Мої слова» as the prompt «📋 Копіювати для AI» puts on the clipboard. */
async function copiedList(reader: Reader) {
  await reader.page.keyboard.press('l');
  await reader.button('copy').click();
  await expect(reader.button('copy')).toContainText('Скопійовано');
  return reader.page.evaluate(() => navigator.clipboard.readText());
}

test.describe('Words from the panel text', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  test('«З буфера»: a double-click on a word in the panel translates it, and it is saved with the sentence', async ({ reader, page }) => {
    await reader.open('framed');
    await reader.runBookmarklet();
    await copy(page, CLIP);
    await reader.button('clip').click();
    await expect(reader.text).toHaveText('Prove that the citation shows the asset on a map.');

    await reader.dblclickPanelWord('citation');
    await expect(reader.popup).toBeVisible();
    await expect(reader.popup.locator('b')).toHaveText('citation');
    await expect(reader.popup.locator('.flr-pop-main')).toHaveText('[uk] citation');
    await expect(reader.popup.locator('.flr-pop-d')).toHaveText(['дієсл. шепотіти, прошепотіти', 'ім. шепіт']);
    await shownAbove(reader, (await reader.text.boundingBox())!);
    await save(reader);
    await page.keyboard.press('Escape');
    await expect(reader.popup).toBeHidden();

    await page.keyboard.press('ArrowRight');
    await expect(reader.text).toHaveText('It must not preview the uploaded zip.');
    await reader.dblclickPanelWord('uploaded');
    await expect(reader.popup.locator('.flr-pop-main')).toHaveText('[uk] uploaded');
    await save(reader);
    await page.keyboard.press('Escape');

    expect(await copiedList(reader)).toBe(PROMPT +
      '1. citation — [uk] citation\n   Контекст: Prove that the citation shows the asset on a map. (ONE-T1040 - Jira)\n' +
      '2. uploaded — [uk] uploaded\n   Контекст: It must not preview the uploaded zip. (ONE-T1040 - Jira)');
  });

  test('page text: a word or a phrase in the panel translates; 🔊, save, Esc and a click outside work as on the page', async ({ reader, page }) => {
    await reader.open('fabulang');
    await reader.runBookmarklet();
    await expect(reader.text).toHaveText(FIRST);

    await reader.text.click(); // a single click does nothing
    await noPopup(reader);

    await reader.dblclickPanelWord('whispered');
    await expect(reader.popup.locator('.flr-pop-main')).toHaveText('[uk] whispered');
    await shownAbove(reader, (await reader.text.boundingBox())!);
    await page.waitForTimeout(400);
    expect(await reader.spoken()).toEqual([]); // no playback
    await expect(reader.counter).toHaveText(/^Речення 1 \//);

    await reader.popup.locator('[data-a=say]').click();
    await expect.poll(() => reader.spoken()).toEqual(['whispered']);
    await save(reader);
    await page.mouse.click(5, 5);
    await expect(reader.popup).toBeHidden();

    await reader.dblclickPanelWord('whispered'); // already saved
    await expect(reader.popup.locator('.flr-save')).toHaveText('✓ У списку');
    await page.keyboard.press('Escape');
    await expect(reader.popup).toBeHidden();

    await selectPanelPhrase(reader, 'love to work');
    await expect(reader.popup.locator('b')).toHaveText('love to work');
    await expect(reader.popup.locator('.flr-pop-main')).toHaveText('[uk] love to work');
    await page.keyboard.press('Escape');

    expect(await copiedList(reader)).toBe(PROMPT +
      `1. whispered — [uk] whispered\n   Контекст: ${FIRST} (Just Be Confident)`);
  });

  test('«Без тексту»: nothing to translate while the text is hidden, the sentence translates once revealed', async ({ reader, page }) => {
    await reader.open('fabulang');
    await reader.runBookmarklet();
    await reader.setMode('Без тексту');
    await expect(reader.text).toHaveText('🙈 Текст приховано');
    await reader.dblclickPanelWord('Текст');
    await noPopup(reader);

    await page.keyboard.press('v');
    await expect(reader.text).toHaveText(FIRST);
    await reader.dblclickPanelWord('whispered');
    await expect(reader.popup.locator('.flr-pop-main')).toHaveText('[uk] whispered');
  });

  test('«Диктант»: the original shown after a check translates; the result line and the field do not', async ({ reader }) => {
    await reader.open('fabulang');
    await reader.runBookmarklet();
    await reader.setMode('Диктант');
    await reader.dictation.fill('whispered love work there alan');
    await reader.dictation.press('Enter');
    await expect(reader.original).toHaveText(FIRST);

    await reader.panel.locator('.flr-result .flr-ok').first().dblclick();
    await noPopup(reader);
    await reader.dictation.dblclick({ position: { x: 20, y: 12 } }); // on «whispered»
    await noPopup(reader);

    await reader.dblclickPanelWord('whispered', '.flr-orig');
    await expect(reader.popup.locator('.flr-pop-main')).toHaveText('[uk] whispered');
    await shownAbove(reader, (await reader.original.boundingBox())!);
    await save(reader);
    await reader.page.keyboard.press('Escape');
    expect(await copiedList(reader)).toBe(PROMPT +
      `1. whispered — [uk] whispered\n   Контекст: ${FIRST} (Just Be Confident)`);
  });

  test('the sentence translation, a note, the hint and the paste field open no popup', async ({ reader, page }) => {
    await reader.open('framed');
    await reader.runBookmarklet();
    await expect(reader.text).toHaveText('Скопіюй текст (Ctrl+C) і натисни «З буфера» (C).');
    await reader.dblclickPanelWord('текст', '.flr-text');
    await noPopup(reader);

    await copy(page, '  ');
    await reader.button('clip').click();
    const note = reader.panel.locator('.flr-note');
    await expect(note).toBeVisible();
    await reader.dblclickPanelWord('буфері', '.flr-note');
    await noPopup(reader);

    await page.evaluate(() => { (navigator.clipboard as any).readText = () => Promise.reject(new DOMException('denied', 'NotAllowedError')); });
    await reader.button('clip').click();
    const paste = reader.panel.locator('.flr-paste');
    await expect(paste).toBeVisible();
    await paste.fill('Some pasted words');
    await paste.dblclick({ position: { x: 14, y: 12 } }); // on «Some»
    await noPopup(reader);
    await paste.press('Escape');

    await page.evaluate(() => { delete (navigator.clipboard as any).readText; });
    await copy(page, CLIP);
    await reader.button('clip').click();
    await page.keyboard.press('t');
    await expect(reader.translation).toHaveText('[uk] Prove that the citation shows the asset on a map.');
    await reader.dblclickPanelWord('citation', '.flr-tr');
    await noPopup(reader);
  });

  test('with the panel moved to the top of the window the popup opens below the panel', async ({ reader }) => {
    await reader.open('fabulang');
    await reader.runBookmarklet();
    await reader.dragPanel('top', 0, -2000);
    const p = await reader.panelBox();
    expect(p.y).toBeLessThan(10);

    await reader.dblclickPanelWord('whispered');
    await expect(reader.popup.locator('.flr-pop-main')).toBeVisible();
    const a = (await reader.popup.boundingBox())!;
    expect(a.y).toBeGreaterThanOrEqual(p.y + p.height);
    expect(a.y + a.height).toBeLessThanOrEqual(reader.page.viewportSize()!.height);
  });

  test('a panel as tall as the window: the popup opens beside it, inside the window', async ({ reader, page }) => {
    await reader.open('fabulang');
    await reader.runBookmarklet();
    await reader.dragPanel('top', 0, -2000);
    await reader.dragPanel('s', 0, 2000);
    await reader.dragPanel('e', -500, 0);
    const p = await reader.panelBox(), vp = page.viewportSize()!;
    expect(p.height).toBeGreaterThan(vp.height - 10);

    await reader.dblclickPanelWord('whispered');
    await expect(reader.popup.locator('.flr-pop-main')).toBeVisible();
    const a = (await reader.popup.boundingBox())!;
    const overlap = a.x < p.x + p.width && p.x < a.x + a.width && a.y < p.y + p.height && p.y < a.y + a.height;
    expect(overlap, `popup ${JSON.stringify(a)} and panel ${JSON.stringify(p)} overlap`).toBe(false);
    expect(a.y).toBeGreaterThanOrEqual(0);
    expect(a.y + a.height).toBeLessThanOrEqual(vp.height);
  });

  test('a selection from the panel text onto the page opens no popup', async ({ reader, page }) => {
    await reader.open('blog');
    await reader.runBookmarklet();
    await reader.dragPanel('top', 0, -2000); // the footer, the page's last text before the panel, is in view
    const end = await page.locator('footer p').evaluate(el => { // inside «applies.»
      const n = el.firstChild as Text, i = n.data.indexOf('applies') + 3;
      const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1);
      const b = r.getBoundingClientRect(); return { x: b.left + 1, y: b.top + b.height / 2 };
    });
    const start = await reader.text.evaluate(el => {
      const r = document.createRange(); r.setStart(el.firstChild!, 2); r.setEnd(el.firstChild!, 3);
      const b = r.getBoundingClientRect(); return { x: b.left + 1, y: b.top + b.height / 2 };
    });
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 8 });
    await page.mouse.up();
    const sel = await page.evaluate(() => getSelection()!.toString());
    expect(sel).toMatch(/^lies\.\s+Wh/); // the end of the footer and the start of the panel's sentence
    expect(sel.length).toBeLessThan(300);
    await noPopup(reader);
  });
});
