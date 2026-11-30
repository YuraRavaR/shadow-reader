import { test, expect, BOOKMARKLET_URL, BOOKMARKLET_TEXT } from './helpers/fixtures';

test.describe('Bookmarklet loader', () => {
  test('install page offers the same short loader to drag and to paste', () => {
    expect(BOOKMARKLET_URL).toMatch(/^javascript:/);
    expect(BOOKMARKLET_URL.length).toBeLessThan(500);
    expect(BOOKMARKLET_TEXT).toBe(BOOKMARKLET_URL);
  });

  test('first click loads the app from Pages and opens the panel', async ({ reader }) => {
    await reader.open('blog');
    await reader.runBookmarklet();
    await expect(reader.counter).toHaveText('Речення 1 / 12');
    expect(reader.scriptRequests).toBe(1);
  });

  test('second click on the same page reopens the panel without downloading again', async ({ reader, page }) => {
    await reader.open('blog');
    await reader.runBookmarklet();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(reader.panel).toBeHidden();

    await reader.runBookmarklet();
    await expect(reader.panel).toBeVisible();
    expect(reader.scriptRequests).toBe(1);
  });

  test('on a site whose CSP blocks external scripts, one clear message says to use Tampermonkey', async ({ reader, page }) => {
    const dialogs: string[] = [];
    page.on('dialog', d => { dialogs.push(d.message()); void d.dismiss(); });
    await reader.open('blog', { strictCsp: true });

    await reader.clickBookmarklet();

    await expect.poll(() => dialogs).toEqual([
      'Не вдалося завантажити Shadow Reader: цей сайт блокує закладки або немає інтернету. ' +
      'На таких сайтах використовуй Tampermonkey — інструкція: yuraravar.github.io/shadow-reader',
    ]);
    expect(reader.scriptRequests, 'the browser blocked the script before requesting it').toBe(0);
    await expect(reader.panel).toHaveCount(0);
    expect(dialogs, 'still just the one message').toHaveLength(1);
  });
});
