import { test, expect } from './helpers/fixtures';

test.describe('Practice mode «Без тексту»', () => {
  test.beforeEach(async ({ reader }) => {
    await reader.open('fabulang');
    await reader.runBookmarklet();
  });

  test('the mode select defaults to «Читання» and remembers the choice after a reload', async ({ reader }) => {
    await expect(reader.mode.locator('option:checked')).toHaveText('Читання');
    await reader.mode.selectOption({ label: 'Без тексту' });

    await reader.open('fabulang');
    await reader.runBookmarklet();
    await expect(reader.mode.locator('option:checked')).toHaveText('Без тексту');
  });

  test('the sentence is hidden in the panel and the article is blurred; the current sentence stays outlined', async ({ reader, page }) => {
    await reader.mode.selectOption({ label: 'Без тексту' });
    await expect(reader.text).toHaveText('🙈 Текст приховано');
    for (const i of [0, 1, 4]) expect(await reader.readable(i)).toBe(false);
    await expect(reader.sentence(0)).toHaveClass(/flr-cur/);

    await page.keyboard.press('Space');
    await expect.poll(() => reader.spoken()).toEqual(['"I\'d love to work there," Alan whispered.']);
    await expect(reader.text).toHaveText('🙈 Текст приховано');
  });

  test('the shortcut hint line shows V only in this mode', async ({ reader }) => {
    await expect(reader.keysHint).not.toContainText('V —');
    await reader.mode.selectOption({ label: 'Без тексту' });
    await expect(reader.keysHint).toContainText('V — показати текст');
    await reader.mode.selectOption({ label: 'Читання' });
    await expect(reader.keysHint).not.toContainText('V —');
  });

  test('switching the mode stops playback', async ({ reader, page }) => {
    await page.keyboard.press('a');
    await page.keyboard.press('Space');
    await expect.poll(() => reader.spoken()).toHaveLength(1);
    await expect(reader.button('play')).toHaveText('■ Стоп');
    await reader.mode.selectOption({ label: 'Без тексту' });
    await expect(reader.button('play')).toHaveText('▶ Слухати');
    await page.waitForTimeout(1500); // longer than auto-pause's shortest wait
    expect(await reader.spoken()).toHaveLength(1);
  });

  test('switching back to «Читання» shows the text again', async ({ reader }) => {
    await reader.mode.selectOption({ label: 'Без тексту' });
    await reader.mode.selectOption({ label: 'Читання' });
    await expect(reader.text).toHaveText('"I\'d love to work there," Alan whispered.');
    expect(await reader.readable(1)).toBe(true);
  });

  test('V reveals the current sentence in the panel and on the page; the translation appears only then', async ({ reader, page }) => {
    await reader.mode.selectOption({ label: 'Без тексту' });
    await page.keyboard.press('t');
    await expect(reader.button('tr')).toHaveClass(/flr-on/);
    await expect(reader.translation).toBeHidden();

    await page.keyboard.press('v');
    await expect(reader.text).toHaveText('"I\'d love to work there," Alan whispered.');
    await expect(reader.translation).toHaveText('[uk] "I\'d love to work there," Alan whispered.');
    expect(await reader.readable(0)).toBe(true);
    expect(await reader.readable(1)).toBe(false);
  });

  test('👁 reveals the sentence too; V works on the Ukrainian layout', async ({ reader, page }) => {
    await reader.mode.selectOption({ label: 'Без тексту' });
    await reader.button('reveal').click();
    await expect(reader.text).toHaveText('"I\'d love to work there," Alan whispered.');

    await page.keyboard.press('ArrowRight');
    await expect(reader.text).toHaveText('🙈 Текст приховано');
    await reader.pressUkrainian('м', 'KeyV');
    await expect(reader.text).toHaveText('"But I never do well at interviews."');
  });

  test('moving to another sentence hides the text again, also when going back to a revealed one', async ({ reader, page }) => {
    await reader.mode.selectOption({ label: 'Без тексту' });
    await page.keyboard.press('v');
    await page.keyboard.press('ArrowRight');
    await expect(reader.counter).toHaveText('Речення 2 / 8');
    await expect(reader.text).toHaveText('🙈 Текст приховано');
    expect(await reader.readable(0)).toBe(false);

    await page.keyboard.press('ArrowLeft');
    await expect(reader.counter).toHaveText('Речення 1 / 8');
    await expect(reader.text).toHaveText('🙈 Текст приховано');
    expect(await reader.readable(0)).toBe(false);
  });

  test('a click on a blurred sentence plays it, still hidden', async ({ reader }) => {
    await reader.mode.selectOption({ label: 'Без тексту' });
    await reader.sentence(3).click();
    await expect.poll(async () => (await reader.spoken()).at(-1)).toBe('Alan rang the bell outside the tall office building.');
    await expect(reader.sentence(3)).toHaveClass(/flr-cur/);
    await expect(reader.text).toHaveText('🙈 Текст приховано');
    expect(await reader.readable(3)).toBe(false);
  });

  test('auto-pause moves on without revealing the text', async ({ reader, page }) => {
    await reader.mode.selectOption({ label: 'Без тексту' });
    await page.keyboard.press('a');
    await page.keyboard.press('Space');
    await expect.poll(async () => (await reader.spoken()).length, { timeout: 5000 }).toBeGreaterThanOrEqual(2);
    await expect(reader.counter).not.toHaveText('Речення 1 / 8');
    await expect(reader.text).toHaveText('🙈 Текст приховано');
    expect(await reader.readable(1)).toBe(false);
  });
});

test.describe('«Без тексту» in the userscript', () => {
  test('closing the panel removes the blur; reopening it in this mode brings it back', async ({ reader, page }) => {
    await reader.open('fabulang');
    await reader.runUserscript();
    await page.locator('#flr-launch').click();
    await reader.mode.selectOption({ label: 'Без тексту' });
    expect(await reader.readable(2)).toBe(false);

    await reader.panel.locator('.flr-x').click();
    await expect(reader.panel).toBeHidden();
    for (const i of [0, 2]) expect(await reader.readable(i)).toBe(true);

    await page.locator('#flr-launch').click();
    await expect(reader.text).toHaveText('🙈 Текст приховано');
    for (const i of [0, 2]) expect(await reader.readable(i)).toBe(false);
  });
});

test.describe('«Без тексту» on a selected fragment', () => {
  test('hides the panel text; V reveals it', async ({ reader, page }) => {
    await reader.open('fabulang');
    await page.evaluate(() => {
      localStorage.setItem('flr-mode', JSON.stringify('no-text')); // chosen earlier
      const p = Array.from(document.querySelectorAll('p')).find(p => p.textContent!.startsWith('Alan rang'))!;
      getSelection()!.selectAllChildren(p);
    });
    await reader.runBookmarklet();
    await expect(reader.counter).toHaveText('Речення 1 / 2');
    await expect(page.locator('.flr-s')).toHaveCount(0);
    await expect(reader.text).toHaveText('🙈 Текст приховано');
    await page.keyboard.press('v');
    await expect(reader.text).toHaveText('Alan rang the bell outside the tall office building.');
  });
});
