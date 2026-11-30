import { test, expect } from './helpers/fixtures';

test.describe('Listening and repeating', () => {
  test.beforeEach(async ({ reader }) => {
    await reader.open('fabulang');
    await reader.runBookmarklet();
  });

  test('Space plays the current sentence, → / ← move between sentences', async ({ reader, page }) => {
    await page.keyboard.press('Space');
    await expect.poll(() => reader.spoken()).toEqual(['"I\'d love to work there," Alan whispered.']);
    await expect(reader.state).toContainText('повтори');

    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    await expect(reader.counter).toHaveText('Речення 2 / 8');
    await expect.poll(async () => (await reader.spoken()).at(-1)).toBe('"But I never do well at interviews."');
  });

  test('the best English voice is chosen by default', async ({ reader, page }) => {
    await page.keyboard.press('Space');
    await expect.poll(() => reader.utterances())
      .toEqual([{ text: '"I\'d love to work there," Alan whispered.', voice: 'Zoe (Premium)', rate: 0.9 }]);
  });

  test('clicking a sentence plays it and highlights it', async ({ reader }) => {
    await reader.sentence(3).click();
    await expect.poll(async () => (await reader.spoken()).at(-1)).toBe('Alan rang the bell outside the tall office building.');
    await expect(reader.sentence(3)).toHaveClass(/flr-cur/);
    await expect(reader.page.locator('.flr-cur')).toHaveCount(1);
  });

  test('auto-pause mode moves on by itself and leaves time to repeat', async ({ reader, page }) => {
    await page.keyboard.press('a');
    await expect(reader.button('auto')).toHaveClass(/flr-on/);
    await page.keyboard.press('Space');
    await expect(reader.state).toContainText('твоя черга', { timeout: 2000 });
    await expect.poll(async () => (await reader.spoken()).length, { timeout: 5000 }).toBeGreaterThanOrEqual(2);
  });

  test('a sentence split by a link is highlighted as a whole', async ({ reader, page }) => {
    await reader.open('blog');
    await reader.runBookmarklet();
    await reader.sentence(2).click();
    await expect.poll(() => page.locator('.flr-cur').allTextContents()).toEqual(['I have used ', 'Selenium', ' for years.']);
  });

  test('clicking a link inside the text does not start speech', async ({ reader, page }) => {
    await reader.open('blog');
    await reader.runBookmarklet();
    await page.evaluate(() => document.querySelectorAll('a').forEach(a => a.addEventListener('click', e => e.preventDefault())));
    await page.locator('article p a').first().click();
    await page.waitForTimeout(500);
    expect(await reader.spoken()).toEqual([]);
  });

  test('Esc stops, double Esc closes the panel', async ({ reader, page }) => {
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(reader.panel).toBeHidden();
  });
});
