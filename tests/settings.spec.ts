import { test, expect } from './helpers/fixtures';

const FIRST = '"I\'d love to work there," Alan whispered.';

test.describe('«Налаштування» section', () => {
  test.beforeEach(async ({ reader }) => {
    await reader.open('fabulang');
    await reader.runBookmarklet();
  });

  test('closed when the panel opens; ⚙, the last button of the main row, opens and closes it and is green while open', async ({ reader, page }) => {
    const settings = reader.settings;
    await expect(settings).toBeHidden();
    for (const control of ['mode', 'voice', 'rate', 'pause']) await expect(reader.button(control)).toBeHidden();
    await expect(page.locator('#flr-panel .flr-row').first().locator('button').last()).toHaveAttribute('data-a', 'settings');
    await expect(reader.button('settings')).toHaveAttribute('title', 'Налаштування (O)');
    await expect(reader.button('settings')).not.toHaveClass(/flr-on/);

    await reader.button('settings').click();
    await expect(settings).toBeVisible();
    await expect(reader.button('settings')).toHaveClass(/flr-on/);
    await expect(settings.locator('label')).toHaveText([/^Режим/, /^Голос/, /^Швидкість/, /^Пауза/]);
    for (const control of ['mode', 'voice', 'rate', 'pause']) await expect(settings.locator(`[data-a=${control}]`)).toBeVisible();
    await expect(settings.locator('label', { hasText: 'Пауза' }))
      .toHaveAttribute('title', 'Скільки часу лишати на повторення в авто-режимі (× довжина речення)');

    await reader.button('settings').click();
    await expect(settings).toBeHidden();
    await expect(reader.button('settings')).not.toHaveClass(/flr-on/);
  });

  test('O opens and closes it, also as щ on the Ukrainian layout; the hint line mentions O', async ({ reader, page }) => {
    await expect(reader.keysHint).toContainText('O — налаштування');
    await page.keyboard.press('o');
    await expect(reader.settings).toBeVisible();
    await expect(reader.button('settings')).toHaveClass(/flr-on/);
    await page.keyboard.press('O');
    await expect(reader.settings).toBeHidden();
    await reader.pressUkrainian('щ', 'KeyO');
    await expect(reader.settings).toBeVisible();
    await reader.pressUkrainian('Щ', 'KeyO');
    await expect(reader.settings).toBeHidden();
  });

  test('O does nothing while typing in «Диктант»', async ({ reader, page }) => {
    await reader.setMode('Диктант');
    await reader.button('settings').click();
    await expect(reader.settings).toBeHidden();
    await reader.dictation.click();
    await page.keyboard.type('o');
    await expect(reader.dictation).toHaveValue('o');
    await expect(reader.settings).toBeHidden();
  });

  test('Esc closes the section first, without stopping playback; then Esc stops and Esc Esc closes the panel', async ({ reader, page }) => {
    await page.keyboard.press('o');
    await page.keyboard.press('Space');
    await expect(reader.button('play')).toHaveText('■ Стоп');
    await page.keyboard.press('Escape');
    await expect(reader.settings).toBeHidden();
    await expect(reader.panel).toBeVisible();
    await expect.poll(() => reader.spoken()).toEqual([FIRST]);
    await page.waitForTimeout(700); // not a double press with the next Esc

    await page.keyboard.press('Space');
    await expect(reader.button('play')).toHaveText('■ Стоп');
    await page.keyboard.press('Escape');
    await expect(reader.button('play')).toHaveText('▶ Слухати');
    await expect(reader.panel).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(reader.panel).toBeHidden();
  });

  test('with the translation popup open, Esc closes the popup first, then the section', async ({ reader, page }) => {
    await page.keyboard.press('o');
    await reader.dblclickWord('whispered');
    await expect(reader.popup).toBeVisible();
    await expect(reader.settings).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(reader.popup).toBeHidden();
    await expect(reader.settings).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(reader.settings).toBeHidden();
    await expect(reader.panel).toBeVisible();
  });

  test('opening the section closes «Мої слова», and opening «Мої слова» closes the section', async ({ reader, page }) => {
    const list = page.locator('#flr-panel .flr-list');
    await page.keyboard.press('l');
    await expect(list).toBeVisible();
    await reader.button('settings').click();
    await expect(reader.settings).toBeVisible();
    await expect(list).toBeHidden();
    await expect(reader.listButton).not.toHaveClass(/flr-on/);

    await reader.listButton.click();
    await expect(list).toBeVisible();
    await expect(reader.settings).toBeHidden();
    await expect(reader.button('settings')).not.toHaveClass(/flr-on/);
  });

  test('the top row shows the mode after the counter', async ({ reader, page }) => {
    await expect(reader.top).toContainText('Речення 1 / 8 · «Читання»');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await reader.setMode('Диктант');
    await expect(reader.top).toContainText('Речення 3 / 8 · «Диктант»');
    await reader.setMode('Без тексту');
    await expect(reader.top).toContainText('Речення 3 / 8 · «Без тексту»');
  });

  test('the section stays open while values change; a new voice or speed replays the sentence', async ({ reader }) => {
    await reader.openSettings();
    await reader.settings.locator('[data-a=voice]').selectOption({ label: 'Samantha (en-US)' });
    await expect.poll(() => reader.utterances()).toEqual([{ text: FIRST, voice: 'Samantha', rate: 0.9 }]);
    await expect(reader.settings).toBeVisible();

    await reader.setSpeed(1.1);
    await expect.poll(async () => (await reader.utterances()).at(-1)).toEqual({ text: FIRST, voice: 'Samantha', rate: 1.1 });
    await expect(reader.settings).toBeVisible();
    await expect(reader.button('settings')).toHaveClass(/flr-on/);
  });

  test('choosing «Диктант» in the section focuses the field and plays the sentence', async ({ reader }) => {
    await reader.setMode('Диктант');
    await expect(reader.dictation).toBeFocused();
    await expect.poll(() => reader.spoken()).toEqual([FIRST]);
    await expect(reader.settings).toBeVisible();
  });

  test('closed again each time the panel opens; mode, voice, speed and pause are still remembered per site', async ({ reader, page }) => {
    await reader.setMode('Без тексту');
    await reader.settings.locator('[data-a=voice]').selectOption({ label: 'Samantha (en-US)' });
    await reader.setSpeed(1.1);
    await reader.settings.locator('[data-a=pause]').evaluate((el: HTMLInputElement) => {
      el.value = '2.5';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });

    await page.keyboard.press('Escape'); // closes the section
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(reader.panel).toBeHidden();
    await reader.runBookmarklet();
    await expect(reader.settings).toBeHidden();

    await page.keyboard.press('o');
    await reader.open('fabulang');
    await reader.runBookmarklet();
    await expect(reader.settings).toBeHidden();
    await expect(reader.top).toContainText('· «Без тексту»');
    await reader.openSettings();
    await expect(reader.mode.locator('option:checked')).toHaveText('Без тексту');
    await expect(reader.settings.locator('[data-a=voice] option:checked')).toHaveText('Samantha (en-US)');
    await expect(reader.settings.locator('[data-a=rate]')).toHaveValue('1.1');
    await expect(reader.settings).toContainText('1.10×');
    await expect(reader.settings.locator('[data-a=pause]')).toHaveValue('2.5');
    await expect(reader.settings).toContainText('2.5×');
  });
});

test.describe('«Налаштування» with clipboard text', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  test('the top row shows both the clipboard marker and the mode', async ({ reader, page }) => {
    await reader.open('fabulang');
    await reader.runBookmarklet();
    await page.evaluate(() => navigator.clipboard.writeText('One. Two. Three is here.'));
    await reader.button('clip').click();
    await expect(reader.counter).toHaveText('Речення 1 / 3 (з буфера)');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(reader.top).toContainText('Речення 3 / 3 (з буфера) · «Читання»');
  });
});
