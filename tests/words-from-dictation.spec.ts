import { test, expect, type Reader } from './helpers/fixtures';

const FIRST = '"I\'d love to work there," Alan whispered.';

/** A word of the result line, by its kind and the text it shows. */
const word = (reader: Reader, kind: 'ok' | 'missing' | 'extra' | 'typo', text: string) =>
  reader.panel.locator(`.flr-result .flr-${kind}`, { hasText: text });
/** The popup is open for `text` and has its translation. */
async function translated(reader: Reader, text: string) {
  await expect(reader.popup.locator('b')).toHaveText(text);
  await expect(reader.popup.locator('.flr-pop-main')).toHaveText(`[uk] ${text}`);
  await expect(reader.popup).toBeVisible();
}
/** «Диктант» with the current sentence checked against `typed`. */
async function check(reader: Reader, typed: string) {
  await reader.dictation.fill(typed);
  await reader.dictation.press('Enter');
}

test.describe('Words from a «Диктант» check', () => {
  test.beforeEach(async ({ reader }) => {
    await reader.open('fabulang');
    await reader.runBookmarklet();
    await reader.setMode('Диктант');
    await check(reader, 'I love to wrk very there whispered'); // I→I'd, wrk→work, extra «very», missing «Alan»
  });

  test('a click on a missing word translates it, on a misspelled one its correct form', async ({ reader }) => {
    await word(reader, 'missing', 'Alan').click();
    await translated(reader, 'Alan');
    await expect(reader.popup.locator('.flr-pop-d')).toHaveCount(2); // the meanings, as for any word
    const popup = (await reader.popup.boundingBox())!, panel = await reader.panelBox();
    expect(popup.y + popup.height).toBeLessThanOrEqual(panel.y);

    await word(reader, 'typo', 'wrk').locator('.flr-bad').click();
    await translated(reader, 'work');
    await word(reader, 'typo', 'I\'d').locator('.flr-fix').click();
    await translated(reader, 'I\'d');
    expect(await reader.page.evaluate(() => localStorage.getItem('flr-words'))).toBeNull(); // a click doesn't save
  });

  test('«➕ У список» saves the word with the sentence, and Enter then plays the next one', async ({ reader, page }) => {
    await word(reader, 'typo', 'wrk').click();
    await translated(reader, 'work');
    await reader.popup.locator('.flr-save').click();
    await expect(reader.popup.locator('.flr-save')).toHaveText('✓ У списку');
    await expect(reader.dictation).toBeFocused();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('flr-words')!).map((w: any) => [w.w, w.tr, w.ctx]));
    expect(saved).toEqual([['work', '[uk] work', FIRST]]);

    await page.keyboard.press('Enter');
    await expect(reader.counter).toHaveText('Речення 2 / 8');
    await expect(reader.popup).toBeHidden();
    await expect(reader.popup.locator('.flr-save')).toHaveText('✓ У списку'); // Enter pressed no popup button
    await expect.poll(async () => (await reader.spoken()).at(-1)).toBe('"But I never do well at interviews."');

    await reader.listButton.click();
    await expect(reader.panel.locator('.flr-li')).toHaveCount(1);
    await expect(reader.panel.locator('.flr-li')).toContainText('work');
  });

  test('Esc closes the popup first, then leaves the field; ✕, 🔊 and a click outside keep the cursor in the field', async ({ reader, page }) => {
    const alan = word(reader, 'missing', 'Alan');
    await alan.click();
    await translated(reader, 'Alan');
    await reader.popup.locator('[data-a=say]').click();
    await expect.poll(async () => (await reader.spoken()).at(-1)).toBe('Alan');
    await expect(reader.popup).toBeVisible();
    await expect(reader.dictation).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(reader.popup).toBeHidden();
    await expect(reader.dictation).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(reader.dictation).not.toBeFocused();

    await alan.click(); // also when the field was left before
    await expect(reader.dictation).toBeFocused();
    await reader.popup.locator('[data-a=close]').click();
    await expect(reader.popup).toBeHidden();
    await expect(reader.dictation).toBeFocused();

    await alan.click();
    await page.mouse.click(5, 5);
    await expect(reader.popup).toBeHidden();
    await expect(reader.dictation).toBeFocused();

    await alan.click();
    await reader.button('tr').click(); // a button of the panel
    await expect(reader.popup).toBeHidden();
    await expect(reader.dictation).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(reader.counter).toHaveText('Речення 2 / 8');
  });

  test('text selected in the popup stays selected; Esc then closes it and puts the cursor back in the field', async ({ reader, page }) => {
    await word(reader, 'missing', 'Alan').click();
    await translated(reader, 'Alan');
    await reader.popup.locator('b').dblclick();
    expect(await page.evaluate(() => String(getSelection()).trim())).toBe('Alan');
    await expect(reader.popup).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(reader.popup).toBeHidden();
    await expect(reader.dictation).toBeFocused();
  });

  test('a click opens the popup also when the panel is updated in the middle of it', async ({ reader, page }) => {
    await reader.dictation.press('Tab'); // the panel is updated when the sentence starts and ends
    await word(reader, 'missing', 'Alan').hover();
    await page.mouse.down();
    await expect(reader.state).not.toHaveText('🔊 слухай');
    await page.mouse.up();
    await translated(reader, 'Alan');
  });

  test('a double-click opens one popup, which stays open', async ({ reader, page }) => {
    await page.evaluate(() => {
      const w = window as any;
      w.__popup = [];
      new MutationObserver(() => {
        const shown = document.getElementById('flr-pop')?.style.display ?? 'none';
        if (w.__popup.at(-1) !== shown) w.__popup.push(shown);
      }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['style'] });
    });
    await word(reader, 'missing', 'Alan').dblclick({ delay: 40 });
    await translated(reader, 'Alan');
    await page.waitForTimeout(300);
    expect((await page.evaluate(() => (window as any).__popup as string[])).filter(d => d !== 'none')).toEqual(['block']);
    expect((await reader.translations()).filter(t => t.text === 'Alan')).toHaveLength(1);
    expect(await page.evaluate(() => String(getSelection()).trim())).toBe('');
  });

  test('correct and extra words do nothing; words to click show a pointer and a tooltip', async ({ reader, page }) => {
    for (const w of [word(reader, 'ok', 'love'), word(reader, 'extra', 'very')]) {
      await w.click();
      await page.waitForTimeout(100);
      await expect(reader.popup).toBeHidden();
      await expect(w).not.toHaveCSS('cursor', 'pointer');
      await expect(w).not.toHaveAttribute('title');
    }
    await expect(word(reader, 'missing', 'Alan')).toHaveCSS('cursor', 'pointer');
    await expect(word(reader, 'missing', 'Alan')).toHaveAttribute('title', 'Клік — переклад: Alan');
    await expect(word(reader, 'typo', 'wrk')).toHaveCSS('cursor', 'pointer');
    await expect(word(reader, 'typo', 'wrk')).toHaveAttribute('title', 'Клік — переклад: work');
  });

  test('a double-click on a word in the original still translates it, also after a word of the result', async ({ reader, page }) => {
    await word(reader, 'missing', 'Alan').click();
    await translated(reader, 'Alan');
    await reader.dblclickPanelWord('whispered', '.flr-orig');
    await translated(reader, 'whispered');
    await page.keyboard.press('Escape');
    await expect(reader.popup).toBeHidden();
    await page.keyboard.press('ArrowRight'); // the field was left, as before
    await expect(reader.counter).toHaveText('Речення 2 / 8');
  });

  test('moving to another sentence closes the popup of a word of the original too', async ({ reader, page }) => {
    await reader.dblclickPanelWord('whispered', '.flr-orig');
    await translated(reader, 'whispered');
    await page.keyboard.press('ArrowRight');
    await expect(reader.counter).toHaveText('Речення 2 / 8');
    await expect(reader.popup).toBeHidden();
  });
});

test('on the last sentence Enter closes the popup and the panel says the text has ended', async ({ reader }) => {
  await reader.open('fabulang');
  await reader.runBookmarklet();
  await reader.setMode('Диктант');
  await reader.sentence(7).click();
  await expect(reader.counter).toHaveText('Речення 8 / 8');
  await check(reader, 'so can');
  await word(reader, 'missing', 'I').click();
  await translated(reader, 'I');
  await reader.page.keyboard.press('Enter');
  await expect(reader.popup).toBeHidden();
  await expect(reader.panel.locator('.flr-note')).toHaveText('Кінець тексту');
});

test('a number missed in «Диктант» is not clickable: there is nothing to translate', async ({ reader, page }) => {
  await reader.open('blog');
  await reader.runBookmarklet();
  await page.keyboard.press('ArrowRight');
  await reader.setMode('Диктант');
  await check(reader, 'by john five min');
  expect(await reader.result()).toEqual(['ok:By', 'ok:John', 'typo:five→5', 'ok:min', 'missing:read']);
  await expect(word(reader, 'typo', 'five')).not.toHaveAttribute('title');
  await word(reader, 'typo', 'five').click();
  await page.waitForTimeout(300);
  await expect(reader.popup).toBeHidden();
  await word(reader, 'missing', 'read').click();
  await translated(reader, 'read');
});

test('«Ділити довгі речення»: a word of a part is saved with the whole sentence', async ({ reader, page }) => {
  await reader.open('long');
  await reader.runBookmarklet();
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowRight'); // to the first long sentence
  await reader.openSettings();
  await reader.panel.getByRole('switch', { name: 'Ділити довгі речення' }).click();
  await reader.setMode('Диктант');
  await reader.dictation.press('Enter');
  await expect(reader.original).toHaveText('When the last train finally left the station, most of the tired passengers were already asleep,');
  await word(reader, 'missing', 'passengers').click();
  await translated(reader, 'passengers');
  await reader.popup.locator('.flr-save').click();
  await expect(reader.popup.locator('.flr-save')).toHaveText('✓ У списку');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('flr-words')!).map((w: any) => [w.w, w.ctx]));
  expect(saved).toEqual([['passengers', 'When the last train finally left the station, most of the tired passengers were already asleep, ' +
    'and the old conductor walked slowly from one carriage to the next, humming a song that nobody knew.']]);
});
