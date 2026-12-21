import { test, expect, type Reader } from './helpers/fixtures';
import type { Page } from '@playwright/test';

/** Sends a keydown to the page, as any layout would; returns whether the app took the key (the page then never sees it). */
const press = (page: Page, key: string, init: KeyboardEventInit = {}) => page.evaluate(([key, init]) =>
  !document.body.dispatchEvent(new KeyboardEvent('keydown', { ...init as object, key: key as string, bubbles: true, cancelable: true })), [key, init] as const);
const on = (reader: Reader, button: string) => reader.button(button).evaluate(el => /flr-on|flr-rec/.test(el.className));

test.describe('Every shortcut works on both layouts, in both cases', () => {
  test.beforeEach(async ({ reader, page }) => {
    await page.addInitScript(() => {
      const w = window as any;
      w.__asked = [];
      Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: () => { w.__asked.push('mic'); return new Promise(() => {}); } } });
      Object.defineProperty(navigator, 'clipboard', { value: { readText: async () => { w.__asked.push('clipboard'); return ''; } } });
    });
    await reader.open('fabulang');
    await reader.runBookmarklet();
  });

  for (const [button, keys] of [
    ['auto', 'aAфФ'], ['slow', 'sSіІ'], ['mute', 'nNтТ'], ['tr', 'tTеЕ'], ['list', 'lLдД'], ['settings', 'oOщЩ'],
  ] as const) {
    test(`${keys}: toggles ${button}`, async ({ reader, page }) => {
      for (const [i, key] of [...keys].entries()) {
        expect(await press(page, key)).toBe(true);
        expect(await on(reader, button), key).toBe(i % 2 === 0);
      }
    });
  }

  test('mMьЬ: the microphone; cCсС: the clipboard; pPзЗ: the last recording', async ({ page }) => {
    const asked = () => page.evaluate(() => (window as any).__asked.splice(0));
    for (const key of 'mMьЬ') {
      expect(await press(page, key)).toBe(true);
      expect(await asked(), key).toEqual(['mic']);
      await press(page, 'Escape'); // no longer waiting for it
      await page.waitForTimeout(650); // not a double Esc
    }
    for (const key of 'cCсС') {
      expect(await press(page, key)).toBe(true);
      expect(await asked(), key).toEqual(['clipboard']);
    }
    for (const key of 'pPзЗ') expect(await press(page, key), key).toBe(true);
  });

  test('vVмМ: shows the text only in the modes that hide it; in «Читання» the key is the page\'s', async ({ reader, page }) => {
    for (const key of 'vVмМ') expect(await press(page, key), key).toBe(false);
    await reader.setMode('Без тексту');
    for (const key of 'vVмМ') {
      await expect(reader.text).toHaveText('🙈 Текст приховано');
      expect(await press(page, key)).toBe(true);
      await expect(reader.text, key).not.toHaveText('🙈 Текст приховано');
      await press(page, 'ArrowRight');
    }
  });

  test('hHрР: folds the panel and opens it again; folded, the other keys are the page\'s', async ({ reader, page }) => {
    for (const key of 'hHрР') {
      expect(await press(page, key)).toBe(true);
      await expect(reader.panel, key).toBeHidden();
      for (const other of [' ', 'ArrowRight', 'a', 'ф', 's', 'm', 'v', 'Escape']) expect(await press(page, other), other).toBe(false);
      expect(await press(page, key)).toBe(true);
      await expect(reader.panel, key).toBeVisible();
    }
  });

  test('other keys, and any key with Ctrl, Alt or Cmd, are the page\'s', async ({ page }) => {
    for (const key of ['q', 'й', 'Enter', 'Tab', 'ArrowUp', 'F5', 'Shift']) expect(await press(page, key), key).toBe(false);
    for (const mod of ['ctrlKey', 'altKey', 'metaKey']) for (const key of ['a', 'ф', 'c', ' ', 'ArrowRight']) {
      expect(await press(page, key, { [mod]: true }), mod + ' ' + key).toBe(false);
    }
  });

  test('Esc closes one thing at a time: the popup, «Налаштування», then playback; twice in a row, the panel', async ({ reader, page }) => {
    await press(page, 'o');
    await reader.dblclickWord('whispered');
    await expect(reader.popup).toBeVisible();
    await press(page, 'Escape');
    await expect(reader.popup).toBeHidden();
    await expect(reader.settings).toBeVisible();
    await press(page, 'Escape');
    await expect(reader.settings).toBeHidden();
    await press(page, ' ');
    await expect(reader.button('play')).toHaveText('■ Стоп');
    await press(page, 'Escape');
    await expect(reader.button('play')).toHaveText('▶ Слухати');
    await expect(reader.panel).toBeVisible();
    await press(page, 'Escape');
    await expect(reader.panel).toBeHidden();
  });
});

test('the whole hint line in each mode, and with «Без голосу»', async ({ reader, page }) => {
  await reader.open('fabulang');
  await reader.runBookmarklet();
  const click = 'клік по реченню — почати з нього';
  const rest = 'подвійний клік / виділення — переклад слова · L — мої слова · C — текст з буфера · O — налаштування · H — згорнути';
  await expect(reader.keysHint).toHaveText(`Пробіл — слухати/повторити · ← → — речення · A — авто-пауза · R — запис у паузі · S — спершу повільно · N — без голосу · M — запис · P — мій запис · T — переклад речення · ${click} · ${rest}`);
  await reader.setMode('Без тексту');
  await expect(reader.keysHint).toHaveText(`Пробіл — слухати/повторити · V — показати текст · ← → — речення · A — авто-пауза · R — запис у паузі · S — спершу повільно · N — без голосу · M — запис · P — мій запис · T — переклад речення · ${click} · ${rest}`);
  await page.keyboard.press('n');
  await expect(reader.keysHint).toHaveText(`Пробіл — слухати/повторити · V — показати текст · ← → — речення · S — спершу повільно · N — без голосу · M — запис · P — мій запис · T — переклад речення · клік по реченню — перейти до нього · ${rest}`);
  await reader.setMode('Диктант');
  await expect(reader.keysHint).toHaveText(`Enter перевірити · Tab повторити · Esc вийти з поля · Пробіл — слухати/повторити · V — здатися й показати текст · ← → — речення · S — спершу повільно · M — запис · P — мій запис · T — переклад речення · ${click} · ${rest}`);
});
