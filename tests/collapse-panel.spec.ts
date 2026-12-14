import { test, expect } from './helpers/fixtures';

const chip = (page: import('@playwright/test').Page) => page.locator('#flr-mini');

test.describe('Collapsed panel: only word translation', () => {
  test('▁ collapses the panel into a chip: speech stops, nothing is highlighted or blurred; «🎧 Розгорнути» brings it back at the same sentence', async ({ reader, page }) => {
    await reader.open('fabulang');
    await reader.runBookmarklet();
    await reader.setMode('Без тексту');
    await page.keyboard.press('ArrowRight');
    await expect(reader.sentence(1)).toHaveClass(/flr-cur/);
    await expect.poll(() => page.evaluate(() => (window as any).__flr._state.speaking)).toBe(true);

    await page.locator('#flr-panel .flr-min').click();
    await expect(reader.panel).toBeHidden();
    await expect(chip(page)).toBeVisible();
    await expect(chip(page).locator('.flr-mini-open')).toHaveText('🎧 Розгорнути');
    expect(await page.evaluate(() => (window as any).__flr._state.speaking)).toBe(false);
    await expect(page.locator('.flr-s.flr-cur, .flr-s.flr-blur')).toHaveCount(0);
    for (const i of [0, 1, 4]) expect(await reader.readable(i)).toBe(true);

    await chip(page).locator('.flr-mini-open').click();
    await expect(chip(page)).toBeHidden();
    await expect(reader.panel).toBeVisible();
    await expect(reader.counter).toHaveText(/^Речення 2 \//);
    await expect(reader.sentence(1)).toHaveClass(/flr-cur/);
    expect(await reader.readable(0)).toBe(false); // «Без тексту» blurs the article again
  });

  test('collapsed, a double-click or a selected phrase is translated and a word is saved with its sentence', async ({ reader, page }) => {
    await reader.open('blog'); // not Fabulang: there words are translated even with the panel closed
    await reader.runBookmarklet();
    await reader.pressUkrainian('р', 'KeyH'); // H on the Ukrainian layout
    await expect(chip(page)).toBeVisible();

    await reader.dblclickWord('feature');
    await expect(reader.popup).toContainText('[uk] feature');
    await reader.popup.locator('.flr-save').click();
    await expect(reader.popup.locator('.flr-save')).toHaveText('✓ У списку');
    await expect(page.locator('.flr-s.flr-cur')).toHaveCount(0); // saving doesn't bring the highlight back
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('flr-words')!))).toEqual([
      expect.objectContaining({ w: 'feature', tr: '[uk] feature', ctx: 'The auto-waiting feature is a game changer.' }),
    ]);

    await page.keyboard.press('Escape');
    await expect(reader.popup).toBeHidden();
    await reader.dragOver('game changer');
    await expect(reader.popup).toContainText('[uk] game changer');
  });

  test('collapsed, a click on a sentence doesn\'t move or speak, and only H is a shortcut', async ({ reader, page }) => {
    await reader.open('fabulang');
    await reader.runBookmarklet();
    await page.keyboard.press('h');
    await expect(chip(page)).toBeVisible();

    await reader.sentence(3).click();
    await page.waitForTimeout(400); // past the wait that tells a click from a double-click
    for (const key of ['Space', 'ArrowRight', 'l', 'a']) await page.keyboard.press(key);
    expect(await reader.spoken()).toEqual([]);
    expect(await page.evaluate(() => (window as any).__flr._state.cur)).toBe(0);
    await expect(page.locator('.flr-s.flr-cur')).toHaveCount(0);
    await expect(reader.panel).toBeHidden();
    // the page gets the keys: none is cancelled
    expect(await reader.pressUkrainian(' ', 'Space')).toBe(true);
    expect(await reader.pressUkrainian('ArrowRight', 'ArrowRight')).toBe(true);

    await page.keyboard.press('h');
    await expect(reader.panel).toBeVisible();
    await expect(chip(page)).toBeHidden();
    await expect(reader.sentence(0)).toHaveClass(/flr-cur/);
    await expect(reader.keysHint).toContainText('H — згорнути');
  });

  test('collapsed, the bookmarklet expands the panel again', async ({ reader, page }) => {
    await reader.open('fabulang');
    await reader.runBookmarklet();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('h');
    await expect(reader.panel).toBeHidden();
    await reader.runBookmarklet();
    await expect(chip(page)).toBeHidden();
    await expect(reader.sentence(1)).toHaveClass(/flr-cur/);
  });

  test('✕ on the chip closes the app: words are no longer translated', async ({ reader, page }) => {
    await reader.open('blog');
    await reader.runBookmarklet();
    await page.keyboard.press('h');
    await chip(page).locator('.flr-mini-x').click();
    await expect(chip(page)).toBeHidden();
    await expect(reader.panel).toBeHidden();
    await reader.dblclickWord('feature');
    await page.waitForTimeout(300);
    await expect(reader.popup).toBeHidden();
  });

  test('Jira: collapsed, a click on the issue text doesn\'t open the editor and a double-click translates', async ({ reader, page }) => {
    await reader.open('jira');
    await reader.runBookmarklet();
    await page.keyboard.press('h');
    await expect(chip(page)).toBeVisible();

    await reader.sentence(4).click();
    await reader.dblclickWord('nightly');
    await expect(reader.popup).toContainText('[uk] nightly');
    await page.waitForTimeout(400);
    await expect(page.locator('[data-fixture-editor]')).toHaveCount(0);
    expect(await reader.spoken()).toEqual([]);
  });

  test('collapsed or closed, sentences don\'t look clickable: no highlight under the mouse, no hand cursor', async ({ reader, page }) => {
    await reader.open('blog');
    await reader.runBookmarklet();
    const look = async () => {
      await reader.sentence(2).hover();
      await page.waitForTimeout(200); // past the background transition
      return reader.sentence(2).evaluate(el => [getComputedStyle(el).cursor, getComputedStyle(el).backgroundColor]);
    };
    expect(await look()).toEqual(['pointer', 'rgba(255, 214, 0, 0.22)']);
    await page.keyboard.press('h');
    expect(await look()).toEqual(['auto', 'rgba(0, 0, 0, 0)']);
    await page.keyboard.press('h');
    expect(await look()).toEqual(['pointer', 'rgba(255, 214, 0, 0.22)']);
    await page.locator('#flr-panel .flr-x').click();
    expect(await look()).toEqual(['auto', 'rgba(0, 0, 0, 0)']);
  });
});
