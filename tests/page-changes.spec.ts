import { test, expect, type Reader } from './helpers/fixtures';
import type { Page } from '@playwright/test';

// the articles of the `spa` fixture, sentence by sentence
const ONE = ['The first article', 'Rivers carry water from the hills to the sea.', 'They shape the land along the way.',
  'Some rivers freeze in winter.', 'Others flood every spring after the snow melts.'];
const TWO = ['The second article', 'Bees visit thousands of flowers every single day.', 'They bring nectar back to the hive.',
  'A hive can hold fifty thousand bees.', 'Only one of them is the queen.'];
const THREE = ['The third article', 'Mountains rise where the plates of the earth push together.', 'Their peaks are cold all year.',
  'Climbers start early in the morning.', 'The weather turns quickly at the top.'];

/** A click on the article's link in the app's menu: the app renders it in place and pushes its URL. */
const openArticle = (page: Page, name: 'One' | 'Two') => page.locator('nav').getByText(name, { exact: true }).click();
const savedPos = (page: Page, path: string) => page.evaluate(p => localStorage.getItem('flr-pos:' + p), path);
const highlighted = (page: Page) => page.locator('.flr-s.flr-cur');

async function openOne(reader: Reader) {
  await reader.open('spa');
  await reader.runBookmarklet();
  expect(await reader.sentences()).toEqual(ONE);
}

test.describe('The panel follows the page when it changes under it', () => {
  test('another article opened in a single-page app: the open panel reads it, with highlights', async ({ reader, page }) => {
    await openOne(reader);
    await openArticle(page, 'Two');

    await expect.poll(() => reader.sentences()).toEqual(TWO);
    await expect(reader.counter).toHaveText(`Речення 1 / ${TWO.length}`);
    await expect(reader.text).toHaveText(TWO[0]);
    await expect(highlighted(page)).toHaveText(TWO[0]);

    await page.keyboard.press('ArrowRight');
    await expect(highlighted(page)).toHaveText(TWO[1]);
    await expect.poll(async () => (await reader.spoken()).at(-1)).toBe(TWO[1]);
    await reader.sentence(3).click();
    await expect(reader.counter).toHaveText(`Речення 4 / ${TWO.length}`);
    await expect.poll(async () => (await reader.spoken()).at(-1)).toBe(TWO[3]);
  });

  test('speech playing on the old page stops, and nothing from it is spoken after the change', async ({ reader, page }) => {
    await openOne(reader);
    await page.keyboard.press('a'); // auto-pause: it would go on to the next sentence by itself
    await page.keyboard.press(' ');
    await expect.poll(() => reader.spoken()).toEqual([ONE[0]]);
    await openArticle(page, 'Two'); // during the auto-pause wait
    await expect(reader.text).toHaveText(TWO[0]);
    await expect(reader.button('play')).toContainText('Слухати');

    // 🐢 and the article changing while the slow pass is spoken: the normal pass never comes
    await page.keyboard.press('s');
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await reader.spoken()).at(-1)).toBe(TWO[1]);
    await openArticle(page, 'One');
    await page.waitForTimeout(2500); // longer than any auto-pause wait or the pause before the normal pass
    expect(await reader.spoken()).toEqual([ONE[0], TWO[1]]);
    await expect(reader.button('play')).toContainText('Слухати');
  });

  test('Back and Forward restore the position saved for each address', async ({ reader, page }) => {
    await openOne(reader);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(reader.counter).toHaveText(`Речення 3 / ${ONE.length}`);

    await openArticle(page, 'Two');
    await expect(reader.counter).toHaveText(`Речення 1 / ${TWO.length}`); // nothing saved for it yet
    await page.keyboard.press('ArrowRight');
    await expect(reader.text).toHaveText(TWO[1]);

    await page.goBack();
    await expect(reader.text).toHaveText(ONE[2]);
    await expect(reader.counter).toHaveText(`Речення 3 / ${ONE.length}`);
    await expect(highlighted(page)).toHaveText(ONE[2]);
    await page.goForward();
    await expect(reader.text).toHaveText(TWO[1]);
    await expect(highlighted(page)).toHaveText(TWO[1]);
  });

  test("the old page's position is never saved under the new address", async ({ reader, page }) => {
    await openOne(reader);
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
    await expect(reader.counter).toHaveText(`Речення 4 / ${ONE.length}`);
    expect(await savedPos(page, '/articles/one')).toBe('3');

    await openArticle(page, 'Two');
    await expect(reader.text).toHaveText(TWO[0]);
    expect(await savedPos(page, '/articles/two')).toBeNull();
    await page.keyboard.press('ArrowRight');
    await expect(reader.text).toHaveText(TWO[1]);
    expect(await savedPos(page, '/articles/two')).toBe('1');
    expect(await savedPos(page, '/articles/one')).toBe('3');

    // the address changes and a key is pressed at once, before the app renders the new page
    await page.evaluate(() => {
      history.pushState({}, '', '/articles/three');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      (window as any).replaceArticle('three');
    });
    await expect(reader.text).toHaveText(THREE[0]);
    expect(await savedPos(page, '/articles/three')).toBeNull();
    expect(await savedPos(page, '/articles/two')).toBe('1');
  });

  test('the article replaced without a URL change is picked up the same way', async ({ reader, page }) => {
    await openOne(reader);
    await page.keyboard.press('a');
    await page.keyboard.press('ArrowRight'); // plays sentence 2, then waits to go on to 3
    await expect.poll(() => reader.spoken()).toEqual([ONE[1]]);
    const said = (await reader.spoken()).length;

    await page.evaluate(() => (window as any).replaceArticle('three'));
    await expect.poll(() => reader.sentences()).toEqual(THREE);
    // the position saved for the address, which is still /articles/one
    await expect(reader.counter).toHaveText(`Речення 2 / ${THREE.length}`);
    await expect(reader.text).toHaveText(THREE[1]);
    await expect(highlighted(page)).toHaveText(THREE[1]);
    await expect(reader.button('play')).toContainText('Слухати');
    await page.waitForTimeout(1800); // the auto-pause wait would have ended
    expect((await reader.spoken()).length).toBe(said);
  });

  test('a sentence still to come replaced on the page is not spoken: auto-pause reads the page again instead', async ({ reader, page }) => {
    await openOne(reader);
    await page.keyboard.press('a');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight'); // the last sentence of the first paragraph
    await expect.poll(async () => (await reader.spoken()).at(-1)).toBe(ONE[2]);
    const said = (await reader.spoken()).length;
    // during the auto-pause wait the app renders the second paragraph again, with other text
    await page.evaluate(() => { document.querySelectorAll('article p')[1].textContent = 'Lakes are calm. Ponds are small.'; });

    await expect.poll(() => reader.sentences(), { timeout: 4000 }).toEqual([...ONE.slice(0, 3), 'Lakes are calm.', 'Ponds are small.']);
    await expect(reader.text).toHaveText('Lakes are calm.'); // where auto-pause had moved to, saved for the address
    await expect(highlighted(page)).toHaveText('Lakes are calm.');
    await expect(reader.button('play')).toContainText('Слухати');
    expect((await reader.spoken()).length).toBe(said);
  });

  test('text added below the article changes neither the list, the position nor the playback', async ({ reader, page }) => {
    await openOne(reader);
    await page.keyboard.press('a');
    await page.keyboard.press(' ');
    await expect.poll(() => reader.spoken()).toEqual([ONE[0]]);

    await page.evaluate(() => (window as any).loadMore()); // during the auto-pause wait: it goes on to sentence 2
    await expect.poll(() => reader.spoken(), { timeout: 4000 }).toEqual([ONE[0], ONE[1]]);
    expect(await reader.sentences()).toEqual(ONE);
    await expect(reader.counter).toHaveText(`Речення 2 / ${ONE.length}`);
    await expect(highlighted(page)).toHaveText(ONE[1]);
    await expect(page.getByText('This paragraph was loaded later.')).toBeVisible();
  });

  test.describe('text read «З буфера»', () => {
    test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

    test('survives page changes that keep the URL (also a #fragment) and is dropped when the URL changes', async ({ reader, page }) => {
      await openOne(reader);
      await page.evaluate(() => navigator.clipboard.writeText('First copied. Second copied.'));
      await page.keyboard.press('c');
      await expect(reader.counter).toHaveText('Речення 1 / 2 (з буфера)');
      await page.keyboard.press('ArrowRight');

      await page.evaluate(() => (window as any).replaceArticle('three'));
      await page.evaluate(() => (window as any).loadMore());
      await page.evaluate(() => { location.hash = 'comments'; });
      await page.evaluate(() => history.replaceState({}, '', '/articles/one?tab=all')); // a query: the same page
      await page.waitForTimeout(800); // longer than the page needs to be read again
      await expect(reader.counter).toHaveText('Речення 2 / 2 (з буфера)');
      expect(await reader.sentences()).toEqual(['First copied.', 'Second copied.']);

      await openArticle(page, 'Two');
      await expect.poll(() => reader.sentences()).toEqual(TWO);
      await expect(reader.counter).toHaveText(`Речення 1 / ${TWO.length}`);
      await expect(highlighted(page)).toHaveText(TWO[0]);
    });
  });
});
