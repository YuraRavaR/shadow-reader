import { test, expect, type Reader } from './helpers/fixtures';
import type { Page } from '@playwright/test';

const FIRST = '"I\'d love to work there," Alan whispered.';
const SECOND = '"But I never do well at interviews."';

// Chromium's own fake microphone, for the tests that record for real (the others replace the recorder, see `fakeSound`)
test.use({ launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }, permissions: ['microphone'] });

/**
 * A microphone, a recorder and a player under the test's control, and one log of everything heard or recorded, in order
 * (`window.__log`): `mic on`, `mic off`, `say <text>`, `play <n>` (n = which recording), `pause <n>`.
 * A recording's data arrives a moment after it is stopped, as in a browser. A playback lasts until it is paused or
 * `finishPlayback`. With `slowMic` the microphone is given only when the test calls `window.__giveMic()`.
 */
async function fakeSound(page: Page, { slowMic = false } = {}) {
  await page.addInitScript(slowMic => {
    const w = window as any, log: string[] = w.__log = [];
    const synth = window.speechSynthesis as any, speak = synth.speak;
    synth.speak = (u: any) => { log.push('say ' + u.text); speak.call(synth, u); };

    const stream = () => {
      let on = true;
      log.push('mic on');
      return { getTracks: () => [{ stop() { if (on) { on = false; log.push('mic off'); } } }] };
    };
    Object.defineProperty(navigator, 'mediaDevices', { value: {
      getUserMedia: () => slowMic ? new Promise(res => { w.__giveMic = () => res(stream()); }) : Promise.resolve(stream()),
    } });
    // recording n is a playable WAV file of n samples, so a file's size tells which recording it is
    const wav = (n: number) => {
      const v = new DataView(new ArrayBuffer(44 + n));
      [['RIFF', 0], ['WAVE', 8], ['fmt ', 12], ['data', 36]].forEach(([s, at]) => [...s as string].forEach((c, i) => v.setUint8(+at + i, c.charCodeAt(0))));
      v.setUint32(4, 36 + n, true); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
      v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); v.setUint32(40, n, true);
      return new Blob([v.buffer]);
    };
    let takes = 0;
    w.MediaRecorder = class {
      ondataavailable: any; onstop: any; mimeType = 'audio/webm'; state = 'inactive'; take = 0;
      constructor() { w.__recorder = this; }
      start() { this.state = 'recording'; this.take = ++takes; }
      stop() {
        this.state = 'inactive';
        setTimeout(() => { this.ondataavailable?.({ data: wav(this.take) }); this.onstop?.(); }, 30);
      }
    };
    const takeOf = new Map<string, number>(), create = URL.createObjectURL;
    URL.createObjectURL = (b: Blob) => { const url = create.call(URL, b); takeOf.set(url, b.size - 44); return url; };
    const playing: Set<HTMLMediaElement> = w.__playing = new Set();
    HTMLMediaElement.prototype.play = function () { playing.add(this); log.push('play ' + takeOf.get(this.src)); return Promise.resolve(); };
    HTMLMediaElement.prototype.pause = function () { if (playing.delete(this)) log.push('pause ' + takeOf.get(this.src)); };
  }, slowMic);
}
const log = (page: Page) => page.evaluate(() => (window as any).__log as string[]);
const nowPlaying = (page: Page) => page.evaluate(() => (window as any).__playing.size as number);
const finishPlayback = (page: Page) => page.evaluate(() => {
  const playing: Set<HTMLMediaElement> = (window as any).__playing;
  playing.forEach(a => { playing.delete(a); a.dispatchEvent(new Event('ended')); });
});
/** Long enough for a late playback or utterance to show up in the log. */
const settle = (page: Page) => page.waitForTimeout(300);

async function startRecording(reader: Reader) {
  await reader.page.keyboard.press('m');
  await expect(reader.button('rec')).toHaveText('■ Стоп запис');
}
/** Records and leaves «Мій запис» playing. */
async function recordAndPlay(reader: Reader) {
  await startRecording(reader);
  await reader.page.keyboard.press('m');
  await expect.poll(() => log(reader.page)).toEqual(['mic on', 'mic off', 'play 1']);
}

test.describe('Recording', () => {
  test.beforeEach(async ({ reader, page }) => {
    await fakeSound(page);
    await reader.open('fabulang');
    await reader.runBookmarklet();
  });

  test('M or its button ends a recording and plays it back right away', async ({ reader, page }) => {
    await recordAndPlay(reader);
    await expect(reader.button('rec')).toHaveText('🎙 Записати себе');
    await finishPlayback(page);
    await startRecording(reader);
    await reader.button('rec').click();
    await expect.poll(async () => (await log(page)).slice(3)).toEqual(['mic on', 'mic off', 'play 2']);
  });

  for (const [how, leave] of [
    ['closing', (r: Reader) => r.panel.locator('.flr-x').click()],
    ['collapsing', (r: Reader) => r.page.keyboard.press('h')],
    ['Esc', (r: Reader) => r.page.keyboard.press('Escape')],
  ] as const) {
    test(`${how} ends a recording and plays nothing; P plays it later`, async ({ reader, page }) => {
      await startRecording(reader);
      await leave(reader);
      await settle(page);
      expect(await log(page)).toEqual(['mic on', 'mic off']);
      if (how !== 'Esc') await reader.runBookmarklet();
      await expect(reader.button('rec')).toHaveText('🎙 Записати себе');
      await page.keyboard.press('p');
      await expect.poll(() => log(page)).toEqual(['mic on', 'mic off', 'play 1']);
    });
  }

  for (const [how, act, said] of [
    ['→', (r: Reader) => r.page.keyboard.press('ArrowRight'), SECOND],
    ['Space', (r: Reader) => r.page.keyboard.press('Space'), FIRST],
    ['a click on a sentence', (r: Reader) => r.sentence(1).click(), SECOND],
    ['a new speed', (r: Reader) => r.setSpeed(0.8), FIRST],
  ] as const) {
    test(`${how} during a recording ends it first, then the sentence is spoken`, async ({ reader, page }) => {
      await startRecording(reader);
      await act(reader);
      await expect.poll(() => log(page)).toEqual(['mic on', 'mic off', 'say ' + said]);
      await settle(page);
      expect(await log(page)).toHaveLength(3); // not played back
      await page.keyboard.press('p');
      await expect.poll(async () => (await log(page)).at(-1)).toBe('play 1');
    });
  }

  test('a word said from the popup ends the recording first', async ({ reader, page }) => {
    await startRecording(reader);
    await reader.dblclickWord('whispered');
    await reader.popup.locator('[data-a=say]').click();
    await expect.poll(() => log(page)).toEqual(['mic on', 'mic off', 'say whispered']);
  });

  test('a word or a sentence about to be said is dropped when a recording starts', async ({ reader, page }) => {
    await reader.dblclickWord('whispered');
    await expect(reader.popup).toBeVisible();
    // in one go: the speech engine gets a text a moment after it is asked for
    await page.evaluate(() => {
      const key = (key: string) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      document.querySelector<HTMLElement>('#flr-pop [data-a=say]')!.click();
      key('m');
    });
    await settle(page);
    expect(await log(page)).toEqual(['mic on']);
    await page.evaluate(() => {
      const key = (key: string) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      key('ArrowRight'); key('m');
    });
    await settle(page);
    expect(await log(page)).toEqual(['mic on', 'mic off', 'mic on']);
  });

  test('P during a recording ends it and plays that recording, not the one before', async ({ reader, page }) => {
    await recordAndPlay(reader);
    await startRecording(reader);
    await page.keyboard.press('p');
    await expect.poll(async () => (await log(page)).slice(3)).toEqual(['pause 1', 'mic on', 'mic off', 'play 2']);
  });

  test('a recording that ends by itself (the microphone is unplugged) is kept and the microphone released', async ({ reader, page }) => {
    await startRecording(reader);
    await page.evaluate(() => (window as any).__recorder.stop());
    await expect(reader.button('rec')).toHaveText('🎙 Записати себе');
    await expect(reader.button('mine')).toBeEnabled();
    await settle(page);
    expect(await log(page)).toEqual(['mic on', 'mic off']);
  });

  test('closing right after a click on a sentence: it is not spoken', async ({ reader, page }) => {
    await reader.sentence(1).click();
    await page.evaluate(() => (window as any).__flr.close());
    await page.waitForTimeout(600); // the click waits to see whether it is a double-click
    expect(await log(page)).toEqual([]);
  });

  test('an action right after M cancels the playback that was about to start', async ({ reader, page }) => {
    await startRecording(reader);
    await page.evaluate(() => ['m', 'ArrowRight'].forEach(key => document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))));
    await settle(page);
    expect(await log(page)).toEqual(['mic on', 'mic off', 'say ' + SECOND]);
  });
});

test.describe('A microphone given late', () => {
  test.beforeEach(async ({ reader, page }) => {
    await fakeSound(page, { slowMic: true });
    await reader.open('fabulang');
    await reader.runBookmarklet();
    await page.keyboard.press('m');
  });
  const giveMic = (page: Page) => page.evaluate(() => (window as any).__giveMic());

  test('is released at once when the panel was closed meanwhile', async ({ reader, page }) => {
    await reader.panel.locator('.flr-x').click();
    await giveMic(page);
    await settle(page);
    expect(await log(page)).toEqual(['mic on', 'mic off']);
  });

  test('is released at once when a sentence was started or M pressed again meanwhile', async ({ reader, page }) => {
    await page.keyboard.press('Space');
    await expect.poll(() => log(page)).toEqual(['say ' + FIRST]);
    await giveMic(page);
    await expect.poll(async () => (await log(page)).slice(1)).toEqual(['mic on', 'mic off']);
    await expect(reader.button('rec')).toHaveText('🎙 Записати себе');

    await page.keyboard.press('m');
    await page.keyboard.press('m');
    await giveMic(page);
    await expect.poll(async () => (await log(page)).slice(3)).toEqual(['mic on', 'mic off']);
    await expect(reader.button('rec')).toHaveText('🎙 Записати себе');
  });
});

test.describe('«Мій запис» playing', () => {
  test.beforeEach(async ({ reader, page }) => {
    await fakeSound(page);
    await reader.open('fabulang');
    await reader.runBookmarklet();
    await recordAndPlay(reader);
    await expect(reader.button('play')).toHaveText('■ Стоп');
  });

  for (const [how, act] of [
    ['the main button', (r: Reader) => r.button('play').click()],
    ['Space', (r: Reader) => r.page.keyboard.press('Space')],
    ['Esc', (r: Reader) => r.page.keyboard.press('Escape')],
    ['collapsing', (r: Reader) => r.page.keyboard.press('h')],
    ['closing', (r: Reader) => r.panel.locator('.flr-x').click()],
  ] as const) {
    test(`${how} stops it and says nothing`, async ({ reader, page }) => {
      await act(reader);
      await settle(page);
      expect((await log(page)).slice(3)).toEqual(['pause 1']);
      await expect(reader.button('play')).toHaveText('▶ Слухати');
    });
  }

  test('a move to another sentence stops it, also with «Без голосу»', async ({ reader, page }) => {
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await log(page)).slice(3)).toEqual(['pause 1', 'say ' + SECOND]);
    await page.keyboard.press('n');
    await page.keyboard.press('p');
    await page.keyboard.press('ArrowLeft');
    await expect.poll(async () => (await log(page)).slice(5)).toEqual(['play 1', 'pause 1']);
  });

  test('P starts it again: one copy plays', async ({ page }) => {
    await page.keyboard.press('p');
    await expect.poll(async () => (await log(page)).slice(3)).toEqual(['pause 1', 'play 1']);
    expect(await nowPlaying(page)).toBe(1);
  });

  test('when it ends by itself, the main button plays the sentence again', async ({ reader, page }) => {
    await finishPlayback(page);
    await expect(reader.button('play')).toHaveText('▶ Слухати');
    await page.keyboard.press('Space');
    await expect.poll(async () => (await log(page)).slice(3)).toEqual(['say ' + FIRST]);
  });
});

test('with the browser\'s own recorder: a recording ended by → is kept, the microphone is off, and P plays it to its end', async ({ reader, page }) => {
  await page.addInitScript(() => {
    const md = navigator.mediaDevices, get = md.getUserMedia.bind(md), w = window as any;
    md.getUserMedia = async c => (w.__stream = await get(c));
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () { this.addEventListener('ended', () => { w.__ended = this.currentTime; }); return play.call(this); };
  });
  await reader.open('fabulang');
  await reader.runBookmarklet();
  await startRecording(reader);
  await page.waitForTimeout(500);
  await page.keyboard.press('ArrowRight');
  expect(await page.evaluate(() => (window as any).__stream.getTracks().map((t: MediaStreamTrack) => t.readyState))).toEqual(['ended']);
  await expect(reader.button('mine')).toBeEnabled();
  await expect(reader.button('play')).toHaveText('▶ Слухати');
  await page.keyboard.press('p');
  await expect(reader.button('play')).toHaveText('■ Стоп');
  await expect(reader.button('play')).toHaveText('▶ Слухати');
  expect(await page.evaluate(() => (window as any).__ended)).toBeGreaterThan(0.2);
});

test.describe('The shortcuts work as soon as the panel opens', () => {
  const addField = (page: Page) => page.evaluate(() => {
    document.body.insertAdjacentHTML('afterbegin', '<input id="search" autofocus>');
    document.getElementById('search')!.focus();
  });

  test('with a text field of the page focused; a field clicked later gets the keys', async ({ reader, page }) => {
    await reader.open('blog');
    await addField(page);
    await reader.runBookmarklet();
    await page.keyboard.press('Space');
    await expect.poll(() => reader.spoken()).toHaveLength(1);
    await page.keyboard.press('a');
    await expect(reader.button('auto')).toHaveClass(/flr-on/);
    await page.keyboard.press('a');
    await expect(page.locator('#search')).toHaveValue('');

    await page.locator('#search').click();
    await page.keyboard.type('a map');
    await expect(page.locator('#search')).toHaveValue('a map');
    await reader.runBookmarklet(); // already open: the field keeps the focus
    await expect(page.locator('#search')).toBeFocused();
    await expect(reader.button('auto')).not.toHaveClass(/flr-on/);

    await reader.panel.locator('.flr-min').click(); // expanding it is opening it too
    await page.locator('#search').focus();
    await page.locator('.flr-mini-open').click();
    await page.keyboard.press('a');
    await expect(reader.button('auto')).toHaveClass(/flr-on/);
  });

  test('with an iframe from another site focused', async ({ reader, page }) => {
    await reader.open('framed');
    await page.evaluate(() => document.querySelector('.breadcrumbs')!.insertAdjacentHTML('afterend', '<p>The map shows every feature of the asset.</p>'));
    await page.frameLocator('#app').locator('#objective').click();
    expect(await page.evaluate(() => document.activeElement!.id)).toBe('app');
    await reader.runBookmarklet();
    await page.keyboard.press('Space');
    await expect.poll(() => reader.spoken()).toHaveLength(1);
  });

  test('text selected in the focused field is still read', async ({ reader, page }) => {
    await reader.open('blog');
    const field = page.locator('form textarea');
    await field.fill('Sunny mornings make everyone happy. The park was full of people.');
    await field.selectText();
    await reader.runBookmarklet();
    expect(await reader.sentences()).toEqual(['Sunny mornings make everyone happy.', 'The park was full of people.']);
    await page.keyboard.press('Space');
    await expect.poll(() => reader.spoken()).toEqual(['Sunny mornings make everyone happy.']);
  });

  test('the page still scrolls with the keyboard, and the panel shows no focus ring', async ({ reader, page }) => {
    await page.setViewportSize({ width: 1000, height: 400 });
    await reader.open('blog');
    await reader.runBookmarklet();
    expect(await reader.panel.evaluate(el => getComputedStyle(el).outlineStyle)).toBe('none');
    await page.keyboard.press('PageDown');
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
  });
});

test('«Диктант»: after Esc a click on a sentence plays it and puts the cursor back in the field; the arrows leave it', async ({ reader, page }) => {
  await reader.open('fabulang');
  await reader.runBookmarklet();
  await reader.setMode('Диктант');
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowRight');
  await expect(reader.counter).toHaveText('Речення 2 / 8');
  await expect(reader.dictation).not.toBeFocused();
  await reader.sentence(0).click();
  await expect(reader.dictation).toBeFocused();
  await expect(reader.counter).toHaveText('Речення 1 / 8');
  await expect.poll(async () => (await reader.spoken()).at(-1)).toBe(FIRST);
  await page.keyboard.type('I would');
  await expect(reader.dictation).toHaveValue('I would');
});
