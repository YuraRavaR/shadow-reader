import { test, expect } from './helpers/fixtures';

const FIRST = '"I\'d love to work there," Alan whispered.';

test.describe('Practice mode «Диктант»', () => {
  test.beforeEach(async ({ reader }) => {
    await reader.open('fabulang');
    await reader.runBookmarklet();
  });

  test('choosing the mode plays the sentence, focuses the field and blurs the page', async ({ reader }) => {
    await reader.mode.selectOption({ label: 'Диктант' });
    await expect.poll(() => reader.spoken()).toEqual([FIRST]);
    await expect(reader.dictation).toBeFocused();
    await expect(reader.dictation).toHaveValue('');
    await expect(reader.text).toBeHidden();
    for (const i of [0, 1, 4]) expect(await reader.readable(i)).toBe(false);
    await expect(reader.sentence(0)).toHaveClass(/flr-cur/);
  });

  test('Enter checks: case, punctuation and a curly apostrophe are not mistakes; the original is shown and revealed', async ({ reader }) => {
    await reader.mode.selectOption({ label: 'Диктант' });
    await reader.dictation.fill('i’d LOVE to work there alan, whispered');
    await reader.dictation.press('Enter');
    expect(await reader.result()).toEqual(['ok:I\'d', 'ok:love', 'ok:to', 'ok:work', 'ok:there', 'ok:Alan', 'ok:whispered']);
    await expect(reader.original).toHaveText(FIRST);
    expect(await reader.readable(0)).toBe(true);
    expect(await reader.readable(1)).toBe(false);
  });

  test('the result shows missing, extra and misspelled words; a removed word next to an added one is one misspelling', async ({ reader, page }) => {
    await reader.mode.selectOption({ label: 'Диктант' });
    await reader.dictation.fill('I love to wrk very there whispered');
    await reader.dictation.press('Enter');
    expect(await reader.result()).toEqual([
      'typo:I→I\'d', 'ok:love', 'ok:to', 'typo:wrk→work', 'extra:very', 'ok:there', 'missing:Alan', 'ok:whispered',
    ]);
    const style = (sel: string) => page.locator(`#flr-panel .flr-result ${sel}`).first()
      .evaluate(el => ({ color: getComputedStyle(el).color, line: getComputedStyle(el).textDecorationLine }));
    expect(await style('.flr-ok')).toMatchObject({ color: 'rgb(63, 185, 80)' });
    expect(await style('.flr-missing')).toMatchObject({ line: 'line-through' });
    expect(await style('.flr-extra')).toMatchObject({ color: 'rgb(248, 81, 73)' });
    expect(await style('.flr-bad')).toMatchObject({ color: 'rgb(248, 81, 73)' });
  });

  test('a misspelling pairs with the most similar removed word; dashes and hyphens separate words', async ({ reader, page }) => {
    await reader.mode.selectOption({ label: 'Диктант' });
    await reader.dictation.press('Escape');
    for (let k = 0; k < 3; k++) await page.keyboard.press('ArrowRight');
    await expect(reader.counter).toHaveText('Речення 4 / 8');
    await reader.dictation.fill('Alan rang bel outside the tall—office building');
    await reader.dictation.press('Enter');
    expect(await reader.result()).toEqual([
      'ok:Alan', 'ok:rang', 'missing:the', 'typo:bel→bell', 'ok:outside', 'ok:the', 'ok:tall', 'ok:office', 'ok:building',
    ]);
  });

  test('the sentence translation (T) stays hidden until the check', async ({ reader, page }) => {
    await page.keyboard.press('t');
    await reader.mode.selectOption({ label: 'Диктант' });
    await expect(reader.translation).toBeHidden();
    await reader.dictation.press('Enter');
    await expect(reader.translation).toHaveText(`[uk] ${FIRST}`);
  });

  test('a second Enter plays the next sentence with an empty field; going back starts empty too', async ({ reader, page }) => {
    await reader.mode.selectOption({ label: 'Диктант' });
    await reader.dictation.fill('love to work');
    await reader.dictation.press('Enter');
    await reader.dictation.press('Enter');
    await expect(reader.counter).toHaveText('Речення 2 / 8');
    await expect.poll(async () => (await reader.spoken()).at(-1)).toBe('"But I never do well at interviews."');
    await expect(reader.dictation).toBeFocused();
    await expect(reader.dictation).toHaveValue('');
    await expect(reader.original).toBeHidden();
    expect(await reader.readable(0)).toBe(false);

    await reader.dictation.press('Escape');
    await page.keyboard.press('ArrowLeft');
    await expect(reader.counter).toHaveText('Речення 1 / 8');
    await expect(reader.dictation).toHaveValue('');
    await expect(reader.original).toBeHidden();
    expect(await reader.readable(0)).toBe(false);
  });

  test('Tab replays without leaving the field; Space and arrows type instead of firing; Esc leaves the field', async ({ reader, page }) => {
    await reader.mode.selectOption({ label: 'Диктант' });
    await expect.poll(() => reader.spoken()).toHaveLength(1);
    await expect(reader.state).not.toHaveText('🔊 слухай');

    await reader.dictation.press('Tab');
    await expect.poll(() => reader.spoken()).toEqual([FIRST, FIRST]);
    await expect(reader.dictation).toBeFocused();
    await expect(reader.state).not.toHaveText('🔊 слухай');

    await page.keyboard.type('I love');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(300);
    expect(await reader.spoken()).toHaveLength(2);
    await expect(reader.dictation).toHaveValue('I love');
    await expect(reader.counter).toHaveText('Речення 1 / 8');

    await page.keyboard.press('Escape');
    await expect(reader.dictation).not.toBeFocused();
    await expect(reader.panel).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(reader.counter).toHaveText('Речення 2 / 8');
    await page.keyboard.press('ArrowRight'); // the field stays left until you click it
    await expect(reader.counter).toHaveText('Речення 3 / 8');
    await expect(reader.dictation).toHaveValue('');
  });

  test('on the last sentence a second Enter keeps the result', async ({ reader, page }) => {
    await reader.mode.selectOption({ label: 'Диктант' });
    await reader.dictation.press('Escape');
    await reader.sentence(7).click();
    await expect(reader.counter).toHaveText('Речення 8 / 8');
    await reader.dictation.fill('so can I');
    await reader.dictation.press('Enter');
    await reader.dictation.press('Enter');
    await expect(reader.counter).toHaveText('Речення 8 / 8');
    expect(await reader.result()).toEqual(['ok:So', 'ok:can', 'ok:I']);
    await expect(reader.dictation).toHaveValue('so can I');
  });

  test('V gives up: checks what was typed and shows the original; 👁 does the same with an empty field', async ({ reader, page }) => {
    await reader.mode.selectOption({ label: 'Диктант' });
    await reader.dictation.fill('love work');
    await reader.dictation.press('Escape');
    await page.keyboard.press('v');
    expect(await reader.result()).toEqual([
      'missing:I\'d', 'ok:love', 'missing:to', 'ok:work', 'missing:there', 'missing:Alan', 'missing:whispered',
    ]);
    await expect(reader.original).toHaveText(FIRST);
    expect(await reader.readable(0)).toBe(true);
    await expect(reader.button('reveal')).toBeDisabled();
    await expect(reader.dictation).toBeFocused(); // so that Enter moves on
    await reader.dictation.press('Enter');
    await expect(reader.counter).toHaveText('Речення 2 / 8');

    await reader.button('reveal').click();
    expect(await reader.result()).toEqual(['missing:But', 'missing:I', 'missing:never', 'missing:do', 'missing:well', 'missing:at', 'missing:interviews']);
    await expect(reader.original).toHaveText('"But I never do well at interviews."');
  });

  test('auto-pause is ignored and its button inactive; the setting works again in another mode', async ({ reader, page }) => {
    await page.keyboard.press('a');
    await expect(reader.button('auto')).toHaveClass(/flr-on/);

    await reader.mode.selectOption({ label: 'Диктант' });
    await expect(reader.button('auto')).toBeDisabled();
    await expect(reader.button('auto')).not.toHaveClass(/flr-on/);
    await expect.poll(() => reader.spoken()).toHaveLength(1);
    await reader.dictation.press('Escape');
    await page.keyboard.press('a');
    await page.waitForTimeout(1500); // longer than auto-pause's shortest wait
    expect(await reader.spoken()).toHaveLength(1);
    await expect(reader.counter).toHaveText('Речення 1 / 8');

    await reader.mode.selectOption({ label: 'Читання' });
    await expect(reader.button('auto')).toHaveClass(/flr-on/);
    await page.keyboard.press('Space');
    await expect.poll(async () => (await reader.spoken()).length, { timeout: 5000 }).toBeGreaterThanOrEqual(3);
    await expect(reader.counter).not.toHaveText('Речення 1 / 8');
  });

  test('the hint line shows the dictation keys only in this mode', async ({ reader }) => {
    const keys = 'Enter перевірити · Tab повторити · Esc вийти з поля';
    await expect(reader.keysHint).not.toContainText(keys);
    await reader.mode.selectOption({ label: 'Диктант' });
    await expect(reader.keysHint).toContainText(keys);
    await expect(reader.keysHint).not.toContainText('A — авто-пауза');
    await reader.mode.selectOption({ label: 'Без тексту' });
    await expect(reader.keysHint).not.toContainText(keys);
  });
});

test.describe('«Диктант» on a page with a number', () => {
  test('a number written as a word is a misspelling', async ({ reader, page }) => {
    await reader.open('blog');
    await reader.runBookmarklet();
    await reader.mode.selectOption({ label: 'Диктант' });
    await reader.dictation.press('Escape');
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await reader.spoken()).at(-1)).toBe('By John, 5 min read');
    await reader.dictation.fill('by john five min read');
    await reader.dictation.press('Enter');
    expect(await reader.result()).toEqual(['ok:By', 'ok:John', 'typo:five→5', 'ok:min', 'ok:read']);
  });
});

test.describe('«Диктант» in the userscript', () => {
  test('closing the panel removes the blur; reopening it brings back the blur and a focused, empty field', async ({ reader, page }) => {
    await reader.open('fabulang');
    await reader.runUserscript();
    await page.locator('#flr-launch').click();
    await reader.mode.selectOption({ label: 'Диктант' });
    await reader.dictation.fill('I love');
    await reader.dictation.press('Escape');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(reader.panel).toBeHidden();
    for (const i of [0, 2]) expect(await reader.readable(i)).toBe(true);

    await page.locator('#flr-launch').click();
    await expect(reader.dictation).toBeFocused();
    await expect(reader.dictation).toHaveValue('');
    for (const i of [0, 2]) expect(await reader.readable(i)).toBe(false);
  });
});
