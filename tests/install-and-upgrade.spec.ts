import { test, expect } from './helpers/fixtures';

test.describe('Userscript launch and upgrades', () => {
  test('Fabulang story: launcher button opens the panel', async ({ reader, page }) => {
    await reader.open('fabulang');
    await reader.runUserscript();
    await expect(reader.panel).toHaveCount(0);
    await page.locator('#flr-launch').click();
    await expect(reader.panel).toBeVisible();
    await expect(reader.panel).toContainText(/Shadow Reader v\d+\.\d+\.\d+/);
  });

  test('other sites: no button, no translation popup until Alt+Shift+L', async ({ reader, page }) => {
    await reader.open('blog');
    await reader.runUserscript();
    await expect(page.locator('#flr-launch')).toHaveCount(0);
    await reader.dblclickWord('fine');
    await page.waitForTimeout(300);
    await expect(reader.popup).toHaveCount(0);

    await page.keyboard.press('Alt+Shift+KeyL');
    await expect(reader.panel).toBeVisible();
    await expect(reader.counter).toHaveText('Речення 1 / 12');
  });

  test('a newer version replaces an older one already running on the page', async ({ reader, page }) => {
    await reader.open('fabulang');
    await page.evaluate(() => {
      const old = document.createElement('div'); old.id = 'flr-panel'; old.textContent = 'old panel';
      document.body.appendChild(old);
      (window as any).__oldClosed = false;
      (window as any).__flr = { version: '0.9', open() {}, close() { (window as any).__oldClosed = true; } };
    });
    await reader.runBookmarklet();
    expect(await page.evaluate(() => (window as any).__oldClosed)).toBe(true);
    await expect(reader.panel).toHaveCount(1);
    await expect(reader.panel).not.toContainText('old panel');
    await page.keyboard.press('Space');
    await expect.poll(() => reader.spoken()).toHaveLength(1);
  });
});
