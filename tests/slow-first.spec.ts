import { test, expect, type Reader } from './helpers/fixtures';

const FIRST = '"I\'d love to work there," Alan whispered.';
const SECOND = '"But I never do well at interviews."';
const THIRD = '"Just be confident!" said Alan\'s mum.';
const FOURTH = 'Alan rang the bell outside the tall office building.';

/** What the speech engine was asked to say, as [text, rate] pairs. */
const passes = async (reader: Reader) => (await reader.utterances()).map(u => [u.text, u.rate]);
/** A sentence spoken slowly, then at the slider rate. */
const slowThenNormal = (text: string, rate = 0.9) => [[text, 0.7], [text, rate]];

test.describe('«Спершу повільно»', () => {
  test.beforeEach(async ({ reader }) => {
    await reader.open('fabulang');
    await reader.runBookmarklet();
  });

  test('off by default; with 🐢 on a sentence is spoken at 0.7, then after a pause at the slider rate', async ({ reader, page }) => {
    await expect(reader.button('slow')).toHaveText('🐢');
    await expect(reader.button('slow')).not.toHaveClass(/flr-on/);
    await reader.button('slow').click();
    await expect(reader.button('slow')).toHaveClass(/flr-on/);

    await page.keyboard.press('Space');
    await expect.poll(() => passes(reader)).toEqual([[FIRST, 0.7]]);
    await expect(reader.button('play')).toHaveText('■ Стоп');
    await page.waitForTimeout(400); // the slow pass lasts 200 ms, then a 0.6 s pause
    expect(await passes(reader)).toEqual([[FIRST, 0.7]]);
    await expect(reader.button('play')).toHaveText('■ Стоп');
    await expect.poll(() => passes(reader)).toEqual(slowThenNormal(FIRST));
    expect((await reader.utterances()).map(u => u.voice)).toEqual(['Zoe (Premium)', 'Zoe (Premium)']);
    await expect(reader.button('play')).toHaveText('▶ Слухати');
  });

  test('S turns it on and off, also on the Ukrainian layout; arrows and a click on a sentence play slow, then normal', async ({ reader, page }) => {
    await page.keyboard.press('s');
    await expect(reader.button('slow')).toHaveClass(/flr-on/);
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => passes(reader)).toEqual(slowThenNormal(SECOND));

    await reader.sentence(3).click();
    await expect.poll(() => passes(reader)).toEqual([...slowThenNormal(SECOND), ...slowThenNormal(FOURTH)]);

    await reader.pressUkrainian('і', 'KeyS');
    await expect(reader.button('slow')).not.toHaveClass(/flr-on/);
    await page.keyboard.press('ArrowLeft');
    await expect.poll(async () => (await passes(reader)).length).toBe(5);
    await page.waitForTimeout(1000);
    expect((await passes(reader)).slice(4)).toEqual([[THIRD, 0.9]]);

    await reader.pressUkrainian('І', 'KeyS');
    await expect(reader.button('slow')).toHaveClass(/flr-on/);
  });

  test('with the slider at 0.7 or lower the sentence is spoken once', async ({ reader, page }) => {
    await page.keyboard.press('s');
    await reader.setSpeed(0.7); // moving the slider replays the sentence
    await expect.poll(() => passes(reader)).toEqual([[FIRST, 0.7]]);
    await expect(reader.button('play')).toHaveText('▶ Слухати');
    await page.keyboard.press('Space');
    await expect.poll(() => passes(reader)).toEqual([[FIRST, 0.7], [FIRST, 0.7]]);
    await expect(reader.button('play')).toHaveText('▶ Слухати');

    await reader.setSpeed(0.5);
    await expect.poll(async () => (await passes(reader)).length).toBe(3);
    await page.waitForTimeout(1000);
    expect((await passes(reader)).slice(2)).toEqual([[FIRST, 0.5]]);

    await reader.setSpeed(1.1);
    await expect.poll(async () => (await passes(reader)).slice(3)).toEqual(slowThenNormal(FIRST, 1.1));
  });

  test('stopping during the slow pass or the pause prevents the normal pass', async ({ reader, page }) => {
    await page.keyboard.press('s');
    await page.keyboard.press('Space');
    await expect.poll(() => passes(reader)).toEqual([[FIRST, 0.7]]);
    await page.keyboard.press('Space'); // during the slow pass
    await expect(reader.button('play')).toHaveText('▶ Слухати');
    await page.waitForTimeout(1200);
    expect(await passes(reader)).toEqual([[FIRST, 0.7]]);

    await reader.button('play').click();
    await expect.poll(() => passes(reader)).toEqual([[FIRST, 0.7], [FIRST, 0.7]]);
    await page.waitForTimeout(300); // the slow pass is over, the pause is on
    await page.keyboard.press('Escape');
    await expect(reader.button('play')).toHaveText('▶ Слухати');
    await page.waitForTimeout(1200);
    expect(await passes(reader)).toEqual([[FIRST, 0.7], [FIRST, 0.7]]);
  });

  test('moving to another sentence during the slow pass or the pause plays only the new one', async ({ reader, page }) => {
    await page.keyboard.press('s');
    await page.keyboard.press('Space');
    await expect.poll(() => passes(reader)).toEqual([[FIRST, 0.7]]);
    await page.waitForTimeout(300); // in the pause
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => passes(reader)).toEqual([[FIRST, 0.7], ...slowThenNormal(SECOND)]);

    await page.keyboard.press('ArrowLeft');
    await expect.poll(async () => (await passes(reader)).length).toBe(4);
    await reader.sentence(3).click(); // during the slow pass or the pause
    await expect.poll(async () => (await passes(reader)).slice(3)).toEqual([[FIRST, 0.7], ...slowThenNormal(FOURTH)]);
    await page.waitForTimeout(1000);
    expect(await passes(reader)).toEqual([[FIRST, 0.7], ...slowThenNormal(SECOND), [FIRST, 0.7], ...slowThenNormal(FOURTH)]);
  });

  test('auto-pause moves on after the normal pass, with the pause counted from its end', async ({ reader, page }) => {
    await page.keyboard.press('s');
    await page.keyboard.press('a');
    await page.keyboard.press('Space');
    await expect.poll(async () => (await passes(reader)).length, { intervals: [50] }).toBe(2);
    await expect(reader.state).not.toContainText('твоя черга');
    const normalAt = Date.now();
    await expect(reader.state).toContainText('твоя черга');
    await expect.poll(async () => (await passes(reader)).length, { intervals: [50], timeout: 5000 }).toBe(3);
    expect(Date.now() - normalAt).toBeGreaterThan(1200); // auto-pause waits at least 1.2 s after the sentence
    expect(await passes(reader)).toEqual([...slowThenNormal(FIRST), [SECOND, 0.7]]);
    await expect.poll(async () => (await passes(reader)).slice(3)).toEqual([[SECOND, 0.9]]);
  });

  test('word pronunciation in the translation popup is unchanged', async ({ reader, page }) => {
    await page.keyboard.press('s');
    await reader.dblclickWord('whispered');
    await reader.popup.locator('[data-a=say]').click();
    await expect.poll(() => reader.utterances()).toEqual([{ text: 'whispered', voice: 'Zoe (Premium)', rate: 0.9 }]);
    await page.waitForTimeout(1000);
    expect(await reader.utterances()).toHaveLength(1);
  });

  test('the setting is remembered on this site after a reload', async ({ reader, page }) => {
    await reader.button('slow').click();
    await reader.open('fabulang');
    await reader.runBookmarklet();
    await expect(reader.button('slow')).toHaveClass(/flr-on/);
    await page.keyboard.press('Space');
    await expect.poll(() => passes(reader)).toEqual(slowThenNormal(FIRST));

    await reader.open('blog'); // another site has its own settings
    await reader.runBookmarklet();
    await expect(reader.button('slow')).not.toHaveClass(/flr-on/);

    await reader.open('fabulang');
    await reader.runBookmarklet();
    await page.keyboard.press('s');
    await reader.open('fabulang');
    await reader.runBookmarklet();
    await expect(reader.button('slow')).not.toHaveClass(/flr-on/);
  });

  test('works in «Без тексту» and in «Диктант», where Tab replays slow, then normal, and S in the field is just a letter', async ({ reader, page }) => {
    await page.keyboard.press('s');
    await reader.mode.selectOption({ label: 'Без тексту' });
    await page.keyboard.press('Space');
    await expect.poll(() => passes(reader)).toEqual(slowThenNormal(FIRST));

    await reader.mode.selectOption({ label: 'Диктант' }); // plays the sentence
    await expect.poll(async () => (await passes(reader)).slice(2)).toEqual(slowThenNormal(FIRST));
    await reader.dictation.press('Tab');
    await expect.poll(async () => (await passes(reader)).slice(4)).toEqual(slowThenNormal(FIRST));

    await page.keyboard.type('so');
    await expect(reader.dictation).toHaveValue('so');
    await expect(reader.button('slow')).toHaveClass(/flr-on/);
    await reader.dictation.press('Escape');
    await page.keyboard.press('s');
    await expect(reader.button('slow')).not.toHaveClass(/flr-on/);
  });

  test('the hint line shows S in every mode', async ({ reader }) => {
    for (const label of ['Читання', 'Без тексту', 'Диктант']) {
      await reader.mode.selectOption({ label });
      await expect(reader.keysHint).toContainText('S — спершу повільно');
    }
  });
});
