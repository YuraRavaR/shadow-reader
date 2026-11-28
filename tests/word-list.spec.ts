import { test, expect, withGM, USERSCRIPT } from './helpers/fixtures';

test.describe('My words list', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  test('save words with context, copy them as a prompt for an AI chat', async ({ reader, page }) => {
    await reader.open('fabulang');
    await reader.runBookmarklet();
    for (const w of ['whispered', 'confident', 'whispered']) {
      await reader.dblclickWord(w);
      await reader.popup.locator('.flr-save').click();
      await expect(reader.popup.locator('.flr-save')).toHaveText('✓ У списку');
    }
    await page.keyboard.press('Escape');
    await expect(reader.listButton).toHaveText('📒 Мої слова (2)'); // duplicate is not added twice

    await page.keyboard.press('l');
    await reader.button('copy').click();
    await expect(reader.button('copy')).toContainText('Скопійовано');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      'Додай ці слова й фрази в мою Anki-колоду English. Розпиши кожне з прикладами; речення, де я їх зустрів, — нижче.\n\n' +
      '1. whispered — [uk] whispered\n   Контекст: "I\'d love to work there," Alan whispered. (Just Be Confident)\n' +
      '2. confident — [uk] confident\n   Контекст: "Just be confident!" said Alan\'s mum. (Just Be Confident)'
    );
  });

  test('list survives reload; items can be removed and the list cleared', async ({ reader, page }) => {
    await reader.open('fabulang');
    await page.evaluate(() => localStorage.setItem('flr-words', JSON.stringify([{ w: 'a', tr: 'а' }, { w: 'b', tr: 'б' }])));
    await reader.runBookmarklet();
    await expect(reader.listButton).toHaveText('📒 Мої слова (2)');
    await page.keyboard.press('l');
    await page.locator('#flr-panel [data-del="0"]').click();
    await expect(reader.listButton).toHaveText('📒 Мої слова (1)');
    page.once('dialog', d => d.accept());
    await reader.button('clear').click();
    await expect(reader.listButton).toHaveText('📒 Мої слова (0)');
  });

  test('userscript: one list shared by all sites, old per-site words are migrated', async ({ reader, page }) => {
    const gm: Record<string, string> = {};
    await page.exposeFunction('__gmSet', (k: string, v: string) => { gm[k] = v; });

    await reader.open('fabulang');
    await page.evaluate(() => localStorage.setItem('flr-words', JSON.stringify([{ w: 'old', tr: 'старий', ctx: '' }])));
    await reader.runUserscript(withGM(USERSCRIPT, gm));
    await page.locator('#flr-launch').click();
    await expect(reader.listButton).toHaveText('📒 Мої слова (1)');
    expect(await page.evaluate(() => localStorage.getItem('flr-words'))).toBeNull();

    await reader.open('blog');
    await reader.runUserscript(withGM(USERSCRIPT, gm));
    await page.keyboard.press('Alt+Shift+KeyL');
    await reader.dblclickWord('fine');
    await reader.popup.locator('.flr-save').click();
    await expect(reader.listButton).toHaveText('📒 Мої слова (2)');
    expect(JSON.parse(gm.words).map((x: { w: string }) => x.w)).toEqual(['old', 'fine']);
  });
});
