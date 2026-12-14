import { test, expect, withGM, USERSCRIPT } from './helpers/fixtures';

test.describe('«Мої слова»: whose list it is', () => {
  test('bookmarklet: the list says it belongs to this site, also when it is empty', async ({ reader, page }) => {
    await reader.open('blog');
    await reader.runBookmarklet();
    await page.keyboard.press('l');
    const note = page.locator('#flr-panel .flr-list .flr-site');
    await expect(note).toHaveText('Список лише цього сайту (blog.example.com): на інших сайтах — свої');
    await expect(page.locator('#flr-panel .flr-items')).toContainText('Поки порожньо');

    await reader.dblclickWord('feature');
    await reader.popup.locator('.flr-save').click();
    await expect(reader.listButton).toHaveText('📒 Мої слова (1)');
    await expect(note).toBeVisible();
  });

  test('userscript: the list is shared by all sites, so there is no such line', async ({ reader, page }) => {
    const gm: Record<string, string> = {};
    await page.exposeFunction('__gmSet', (k: string, v: string) => { gm[k] = v; });
    await reader.open('blog');
    await reader.runUserscript(withGM(USERSCRIPT, gm));
    await page.keyboard.press('Alt+Shift+KeyL');
    await page.keyboard.press('l');
    await expect(page.locator('#flr-panel .flr-items')).toBeVisible();
    await expect(page.locator('#flr-panel .flr-site')).toHaveCount(0);
  });
});
