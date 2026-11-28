import { test, expect } from './helpers/fixtures';

test.describe('Translation to Ukrainian', () => {
  test.beforeEach(async ({ reader }) => {
    await reader.open('fabulang');
    await reader.runBookmarklet();
  });

  test('double-click on a word shows translation with meanings and does not start speech', async ({ reader }) => {
    await reader.dblclickWord('whispered');
    await expect(reader.popup).toBeVisible();
    await expect(reader.popup.locator('.flr-pop-main')).toHaveText('[uk] whispered');
    await expect(reader.popup.locator('.flr-pop-d')).toHaveText(['дієсл. шепотіти, прошепотіти', 'ім. шепіт']);
    await reader.page.waitForTimeout(400);
    expect(await reader.spoken()).toEqual([]);
  });

  test('🔊 pronounces the selected word; clicking outside closes the popup', async ({ reader, page }) => {
    await reader.dblclickWord('whispered');
    await reader.popup.locator('[data-a=say]').click();
    await expect.poll(() => reader.spoken()).toEqual(['whispered']);
    await page.mouse.click(5, 5);
    await expect(reader.popup).toBeHidden();
  });

  test('T shows the translation of the current sentence', async ({ reader, page }) => {
    await page.keyboard.press('t');
    await expect(page.locator('#flr-panel .flr-tr')).toHaveText('[uk] "I\'d love to work there," Alan whispered.');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#flr-panel .flr-tr')).toHaveText('[uk] "But I never do well at interviews."');
  });

  test('falls back to MyMemory when Google Translate fails', async ({ reader, page }) => {
    await page.evaluate(() => { (window as any).__googleDown = true; });
    await page.keyboard.press('t');
    await expect(page.locator('#flr-panel .flr-tr')).toHaveText('[mm] "I\'d love to work there," Alan whispered.');
  });
});
