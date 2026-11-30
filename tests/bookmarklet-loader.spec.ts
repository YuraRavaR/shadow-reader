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
});
