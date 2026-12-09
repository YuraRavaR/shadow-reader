import { test, expect } from './helpers/fixtures';
import type { Page } from '@playwright/test';

const FIRST = '"I\'d love to work there," Alan whispered.';
const SECOND = '"But I never do well at interviews."';
const THIRD = '"Just be confident!" said Alan\'s mum.';
const FOURTH = 'Alan rang the bell outside the tall office building.';

/** A microphone that records nothing, and a log of what the page plays (`window.__played`): for «▶ Мій запис». */
const fakeRecording = (page: Page) => page.evaluate(() => {
  const w = window as any;
  w.__played = 0;
  HTMLMediaElement.prototype.play = function () { w.__played++; return Promise.resolve(); };
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => ({ getTracks: () => [] }) } });
  w.MediaRecorder = class {
    ondataavailable: any; onstop: any; mimeType = 'audio/webm';
    start() {}
    stop() { this.ondataavailable?.({ data: new Blob(['x']) }); this.onstop?.(); }
  };
});

test.describe('«Без голосу»', () => {
  test.beforeEach(async ({ reader }) => {
    await reader.open('fabulang');
    await reader.runBookmarklet();
  });

  test('🔇 sits after 🐢, is off by default and toggles with the button, N and the Ukrainian т', async ({ reader, page }) => {
    const mute = reader.button('mute');
    await expect(mute).toHaveText('🔇');
    await expect(mute).toHaveAttribute('title', 'Без голосу: перехід між реченнями без озвучки (N)');
    await expect(reader.panel.locator('[data-a=slow] + [data-a=mute]')).toHaveCount(1);
    await expect(mute).not.toHaveClass(/flr-on/);

    await mute.click();
    await expect(mute).toHaveClass(/flr-on/);
    await page.keyboard.press('n');
    await expect(mute).not.toHaveClass(/flr-on/);
    await page.keyboard.press('N');
    await expect(mute).toHaveClass(/flr-on/);
    await reader.pressUkrainian('т', 'KeyN');
    await expect(mute).not.toHaveClass(/flr-on/);
    await reader.pressUkrainian('Т', 'KeyN');
    await expect(mute).toHaveClass(/flr-on/);
  });

  test('→, ←, ⏭, ⏮ and a click on a sentence move the counter, highlight and translation without speaking', async ({ reader, page }) => {
    await page.keyboard.press('n');
    await page.keyboard.press('t');
    await expect(reader.translation).toHaveText(`[uk] ${FIRST}`);

    await page.keyboard.press('ArrowRight');
    await expect(reader.counter).toHaveText('Речення 2 / 8');
    await expect(reader.sentence(1)).toHaveClass(/flr-cur/);
    await expect(reader.sentence(0)).not.toHaveClass(/flr-cur/);
    await expect(reader.text).toHaveText(SECOND);
    await expect(reader.translation).toHaveText(`[uk] ${SECOND}`);

    await page.keyboard.press('ArrowLeft');
    await expect(reader.counter).toHaveText('Речення 1 / 8');
    await expect(reader.translation).toHaveText(`[uk] ${FIRST}`);

    await reader.button('next').click();
    await expect(reader.counter).toHaveText('Речення 2 / 8');
    await reader.button('prev').click();
    await expect(reader.counter).toHaveText('Речення 1 / 8');

    await reader.sentence(3).click();
    await expect(reader.counter).toHaveText('Речення 4 / 8');
    await expect(reader.sentence(3)).toHaveClass(/flr-cur/);
    await expect(reader.translation).toHaveText(`[uk] ${FOURTH}`);

    await page.waitForTimeout(400); // longer than an utterance takes to be queued
    expect(await reader.spoken()).toEqual([]);
    await expect(reader.button('play')).toHaveText('▶ Слухати');
  });

  test('Space and ▶ still speak the current sentence, slow then normal with 🐢 on', async ({ reader, page }) => {
    await page.keyboard.press('n');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Space');
    await expect.poll(() => reader.spoken()).toEqual([SECOND]);
    await expect(reader.button('play')).toHaveText('▶ Слухати');

    await page.keyboard.press('s');
    await reader.button('play').click();
    await expect.poll(async () => (await reader.utterances()).map(u => [u.text, u.rate])).toEqual([[SECOND, 0.9], [SECOND, 0.7], [SECOND, 0.9]]);
  });

  test('turning 🔇 on while a sentence is spoken stops it, also in the pause after the slow pass', async ({ reader, page }) => {
    await page.keyboard.press('Space');
    await expect(reader.button('play')).toHaveText('■ Стоп');
    await page.keyboard.press('n');
    await expect(reader.button('play')).toHaveText('▶ Слухати');
    await expect(reader.state).not.toContainText('слухай');

    await page.keyboard.press('n');
    await page.keyboard.press('s');
    await page.keyboard.press('Space');
    await expect.poll(() => reader.spoken()).toEqual([FIRST, FIRST]); // the slow pass
    await page.waitForTimeout(300); // in the pause before the normal pass
    await page.keyboard.press('n');
    await expect(reader.button('play')).toHaveText('▶ Слухати');
    await page.waitForTimeout(1000);
    expect(await reader.spoken()).toEqual([FIRST, FIRST]);
  });

  test('a silent move scrolls the page to the sentence, clear of the panel', async ({ reader, page }) => {
    await page.addStyleTag({ content: 'main p { margin: 500px 0 }' }); // a long page that a move has to scroll
    await page.keyboard.press('n');
    const vh = page.viewportSize()!.height;
    const covered = async (i: number) => {
      const s = (await reader.sentence(i).boundingBox())!, p = await reader.panelBox();
      return s.y < p.y + p.height && p.y < s.y + s.height || s.y < 0 || s.y + s.height > vh;
    };
    for (let i = 1; i <= 4; i++) {
      await page.keyboard.press('ArrowRight');
      await expect.poll(() => covered(i), { message: `sentence ${i} hidden under the panel or off-screen` }).toBe(false);
    }
    expect(await reader.spoken()).toEqual([]);
  });

  test('«Авто-пауза» is inactive and A does nothing; turning 🔇 off brings the saved choice back', async ({ reader, page }) => {
    await page.keyboard.press('a');
    await expect(reader.button('auto')).toHaveClass(/flr-on/);
    await page.keyboard.press('Space');
    await expect(reader.state).toContainText('твоя черга'); // the auto-pause wait
    await page.keyboard.press('n');
    await expect(reader.state).not.toContainText('твоя черга');
    await expect(reader.button('auto')).toBeDisabled();
    await expect(reader.button('auto')).not.toHaveClass(/flr-on/);
    await expect(reader.keysHint).not.toContainText('A — авто-пауза');

    await page.keyboard.press('a'); // does nothing
    await page.keyboard.press('Space');
    await page.waitForTimeout(1600); // longer than auto-pause's shortest wait
    expect(await reader.spoken()).toEqual([FIRST, FIRST]);
    await expect(reader.counter).toHaveText('Речення 1 / 8');

    await page.keyboard.press('n');
    await expect(reader.button('auto')).toBeEnabled();
    await expect(reader.button('auto')).toHaveClass(/flr-on/);
    await expect(reader.keysHint).toContainText('A — авто-пауза');
  });

  test('in «Диктант» 🔇 is inactive, N does nothing and sentences are spoken; back in «Читання» it is on again', async ({ reader, page }) => {
    await page.keyboard.press('n');
    await reader.setMode('Диктант'); // plays the sentence
    await expect.poll(() => reader.spoken()).toEqual([FIRST]);
    await expect(reader.button('mute')).toBeDisabled();
    await expect(reader.button('mute')).not.toHaveClass(/flr-on/);
    await expect(reader.keysHint).not.toContainText('N — без голосу');

    await reader.dictation.fill('I would love to work there Alan whispered');
    await reader.dictation.press('Enter'); // check
    await reader.dictation.press('Enter'); // next sentence
    await expect(reader.counter).toHaveText('Речення 2 / 8');
    await expect.poll(() => reader.spoken()).toEqual([FIRST, SECOND]);
    await reader.dictation.press('Escape');
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => reader.spoken()).toEqual([FIRST, SECOND, THIRD]);
    await page.keyboard.press('n'); // does nothing
    await expect(reader.button('mute')).not.toHaveClass(/flr-on/);

    await reader.setMode('Читання');
    await expect(reader.button('mute')).toBeEnabled();
    await expect(reader.button('mute')).toHaveClass(/flr-on/);
    await expect(reader.keysHint).toContainText('N — без голосу');
    await page.keyboard.press('ArrowRight');
    await expect(reader.counter).toHaveText('Речення 4 / 8');
    await page.waitForTimeout(400);
    expect(await reader.spoken()).toHaveLength(3);
  });

  test('in «Без тексту» a silent move hides the next sentence as usual', async ({ reader, page }) => {
    await page.keyboard.press('n');
    await reader.setMode('Без тексту');
    await reader.button('reveal').click();
    await expect(reader.text).toHaveText(FIRST);
    await page.keyboard.press('ArrowRight');
    await expect(reader.counter).toHaveText('Речення 2 / 8');
    await expect(reader.text).toHaveText('🙈 Текст приховано');
    expect(await reader.readable(1)).toBe(false);
    await page.waitForTimeout(400);
    expect(await reader.spoken()).toEqual([]);
  });

  test('remembered after reopening the panel and after a reload, on this site only', async ({ reader, page }) => {
    await page.keyboard.press('n');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(reader.panel).toBeHidden();
    await reader.runBookmarklet();
    await expect(reader.button('mute')).toHaveClass(/flr-on/);

    await page.reload();
    await reader.runBookmarklet();
    await expect(reader.button('mute')).toHaveClass(/flr-on/);
    await page.keyboard.press('ArrowRight');
    await expect(reader.counter).toHaveText('Речення 2 / 8');
    await page.waitForTimeout(400);
    expect(await reader.spoken()).toEqual([]);

    await reader.open('blog'); // another site has its own settings
    await reader.runBookmarklet();
    await expect(reader.button('mute')).not.toHaveClass(/flr-on/);
  });

  test('word 🔊 in the translation popup and «▶ Мій запис» are unaffected', async ({ reader, page }) => {
    await page.keyboard.press('n');
    await reader.dblclickWord('whispered');
    await reader.popup.locator('[data-a=say]').click();
    await expect.poll(() => reader.spoken()).toEqual(['whispered']);
    await page.mouse.click(5, 5);

    await fakeRecording(page);
    await page.keyboard.press('m');
    await expect(reader.button('rec')).toHaveText('■ Стоп запис');
    await page.keyboard.press('m'); // the recording stops and is played back
    await expect.poll(() => page.evaluate(() => (window as any).__played)).toBe(1);
    await page.keyboard.press('p');
    await expect.poll(() => page.evaluate(() => (window as any).__played)).toBe(2);
  });

  test('the hint line mentions N outside «Диктант», and a click moves rather than plays while 🔇 is on', async ({ reader, page }) => {
    for (const label of ['Читання', 'Без тексту']) {
      await reader.setMode(label);
      await expect(reader.keysHint).toContainText('N — без голосу');
    }
    await expect(reader.keysHint).toContainText('клік по реченню — почати з нього');
    await page.keyboard.press('n');
    await expect(reader.keysHint).toContainText('клік по реченню — перейти до нього');
  });

  test.describe('with text from the clipboard', () => {
    test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

    test('→ moves through it silently with the translation on', async ({ reader, page }) => {
      await page.evaluate(t => navigator.clipboard.writeText(t), 'Open the asset page. Check the map preview.');
      await page.keyboard.press('c');
      await expect(reader.counter).toHaveText('Речення 1 / 2 (з буфера)');
      await page.keyboard.press('n');
      await page.keyboard.press('t');
      await expect(reader.translation).toHaveText('[uk] Open the asset page.');
      await page.keyboard.press('ArrowRight');
      await expect(reader.counter).toHaveText('Речення 2 / 2 (з буфера)');
      await expect(reader.text).toHaveText('Check the map preview.');
      await expect(reader.translation).toHaveText('[uk] Check the map preview.');
      await page.waitForTimeout(400);
      expect(await reader.spoken()).toEqual([]);
      await page.keyboard.press('Space');
      await expect.poll(() => reader.spoken()).toEqual(['Check the map preview.']);
    });
  });
});
