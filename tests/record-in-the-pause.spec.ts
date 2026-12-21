import { test, expect, type Reader } from './helpers/fixtures';
import { fakeSound, finishPlayback, log, settle } from './helpers/sound';
import type { Page } from '@playwright/test';

const FIRST = '"I\'d love to work there," Alan whispered.';
const SECOND = '"But I never do well at interviews."';
const LAST = 7; // the story's last sentence, from 0

// Chromium's own fake microphone, for the test that records for real (the others replace the recorder, see `fakeSound`)
test.use({ launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }, permissions: ['microphone'] });

/** What is heard and recorded for one sentence, in order: `n` is the number of its recording. */
const cycle = (text: string, n: number) => ['say ' + text, 'mic on', 'mic off', 'say ' + text, 'play ' + n];
const set = (page: Page, name: string, value: unknown) => page.evaluate(([name, value]) => { (window as any)[name as string] = value; }, [name, value]);
const logged = (page: Page, entries: string[]) => expect.poll(() => log(page), { timeout: 10_000, intervals: [20] }).toEqual(entries);
const neverTogether = async (page: Page) => expect(await page.evaluate(() => (window as any).__overlaps)).toEqual([]);

async function openPanel(reader: Reader, options: { slowMic?: boolean } = {}) {
  await fakeSound(reader.page, options);
  await reader.open('fabulang');
  await reader.runBookmarklet();
}
/** Turns «Авто-пауза» and «Запис у паузі» on and plays the current sentence. */
async function start(reader: Reader) {
  await reader.page.keyboard.press('a');
  await reader.page.keyboard.press('r');
  await expect(reader.button('recpause')).toHaveClass(/flr-on/);
  await reader.page.keyboard.press('Space');
}

test('the sentence, the recorded pause, the sentence again, your recording, the next sentence: without a key press', async ({ reader, page }) => {
  await openPanel(reader);
  await set(page, '__playFor', 100);
  await start(reader);
  const [first, second, third, fourth] = await reader.sentences();
  await logged(page, [...cycle(first, 1), ...cycle(second, 2), ...cycle(third, 3), 'say ' + fourth]);
  await neverTogether(page);
});

test('the state line says when to listen, when it records and when your recording plays; Space is «Стоп» all along', async ({ reader, page }) => {
  await openPanel(reader);
  await start(reader);
  for (const [state, entries] of [
    ['🔊 слухай', 1], ['● повторюй — йде запис…', 2], ['🔊 слухай', 4], ['🔊 твій запис', 5],
  ] as const) {
    await expect(reader.state).toHaveText(state);
    await expect.poll(async () => (await log(page)).length).toBe(entries);
    await expect(reader.button('play')).toHaveText('■ Стоп');
  }
  await finishPlayback(page);
  await expect(reader.counter).toHaveText('Речення 2 / 8');
  await expect(reader.state).toHaveText('🔊 слухай');
});

test('the pause is as long as «Пауза» says, counted from the moment the microphone is on', async ({ reader, page }) => {
  await openPanel(reader, { slowMic: true });
  await start(reader);
  await expect(reader.state).toHaveText('🎙 вмикаю мікрофон…');
  await page.waitForTimeout(1500); // longer than the pause
  expect(await log(page)).toEqual(['say ' + FIRST]);
  const recorded = await page.evaluate(() => new Promise<number>(res => {
    const w = window as any, from = performance.now();
    w.__giveMic();
    const t = setInterval(() => { if (w.__log.includes('mic off')) { clearInterval(t); res(performance.now() - from); } }, 10);
  }));
  expect(recorded).toBeGreaterThan(1150); // at least 1.2 s, as without a recording
  expect(recorded).toBeLessThan(2000);
  await logged(page, cycle(FIRST, 1));
});

test('with «Спершу повільно» the first reading is slow, then normal; the repeat is normal only', async ({ reader, page }) => {
  await openPanel(reader);
  await page.keyboard.press('s');
  await start(reader);
  await logged(page, ['say ' + FIRST, ...cycle(FIRST, 1)]);
  expect((await reader.utterances()).map(u => u.rate)).toEqual([0.7, 0.9, 0.9]);
});

test('the last sentence gets every step, then «Кінець тексту»', async ({ reader, page }) => {
  await openPanel(reader);
  await page.evaluate(i => { (window as any).__flr._state.cur = i; }, LAST);
  await start(reader);
  await logged(page, cycle((await reader.sentences())[LAST], 1));
  await expect(reader.panel).not.toContainText('Кінець тексту');
  await finishPlayback(page);
  await expect(reader.panel.locator('.flr-note')).toHaveText('Кінець тексту');
  await expect(reader.button('play')).toHaveText('▶ Слухати');
  await settle(page);
  expect(await log(page)).toHaveLength(5);
});

test.describe('Every way out ends the steps and turns the microphone off', () => {
  const WAYS: [string, (r: Reader) => Promise<unknown>, string[]][] = [
    ['Space', r => r.page.keyboard.press('Space'), []],
    ['Esc', r => r.page.keyboard.press('Escape'), []],
    ['→', r => r.page.keyboard.press('ArrowRight'), ['say ' + SECOND]],
    ['a click on a sentence', r => r.sentence(1).click(), ['say ' + SECOND]],
    ['another mode', r => r.setMode('Без тексту'), []],
    ['collapsing', r => r.page.keyboard.press('h'), []],
    ['closing', r => r.panel.locator('.flr-x').click(), []],
    ['«Без голосу»', r => r.page.keyboard.press('n'), []],
    ['turning «Авто-пауза» off', r => r.page.keyboard.press('a'), []],
  ];
  // the entries in the log when the step is under way
  const STEPS = [['the recording', 2], ['the repeat', 4], ['your recording', 5]] as const;
  for (const [way, act, after] of WAYS) for (const [step, n] of STEPS) {
    test(`${way} during ${step}`, async ({ reader, page }) => {
      await openPanel(reader);
      await set(page, '__sayFor', 800); // time to act during the repeat
      await start(reader);
      const before = cycle(FIRST, 1).slice(0, n);
      await logged(page, before);
      await act(reader);
      const cut = step === 'the recording' ? ['mic off'] : step === 'your recording' ? ['pause 1'] : [];
      await logged(page, [...before, ...cut, ...after]);
      await page.waitForTimeout(after.length ? 300 : 1000); // nothing else comes: no repeat, no playback, no next sentence
      expect(await log(page)).toEqual([...before, ...cut, ...after]);
      await neverTogether(page);
    });
  }

  for (const [way, act] of WAYS.filter(([way]) => !/click/.test(way))) {
    test(`${way} while the microphone is asked for: given later, it is released at once`, async ({ reader, page }) => {
      await openPanel(reader, { slowMic: true });
      await start(reader);
      await expect(reader.state).toHaveText('🎙 вмикаю мікрофон…');
      await act(reader);
      await page.evaluate(() => (window as any).__giveMic());
      await expect.poll(async () => (await log(page)).filter(x => x.startsWith('mic'))).toEqual(['mic on', 'mic off']);
      await expect.poll(async () => (await log(page)).filter(x => x === 'say ' + FIRST)).toHaveLength(1);
    });
  }

  test('R turned off while the microphone is asked for: given later, it is released, and auto-pause goes on', async ({ reader, page }) => {
    await openPanel(reader, { slowMic: true });
    await start(reader);
    await expect(reader.state).toHaveText('🎙 вмикаю мікрофон…');
    await page.keyboard.press('r');
    await page.evaluate(() => (window as any).__giveMic());
    await logged(page, ['say ' + FIRST, 'mic on', 'mic off', 'say ' + SECOND]);
  });

  test('a word said from the popup during the recording', async ({ reader, page }) => {
    await openPanel(reader);
    await set(page, '__sayFor', 1500); // so the pause is long enough to find the word
    await start(reader);
    await logged(page, ['say ' + FIRST, 'mic on']);
    await reader.dblclickWord('whispered');
    await reader.popup.locator('[data-a=say]').click();
    await logged(page, ['say ' + FIRST, 'mic on', 'mic off', 'say whispered']);
    await settle(page);
    expect(await log(page)).toHaveLength(4);
    await neverTogether(page);
  });

  test('a stop while the recorder still delivers the recording: no repeat, and P plays it', async ({ reader, page }) => {
    await openPanel(reader);
    await start(reader);
    await logged(page, ['say ' + FIRST, 'mic on']);
    await page.evaluate(() => { // Esc in the same moment as the recorder is stopped at the end of the pause
      const rec = (window as any).__recorder, stop = rec.stop;
      rec.stop = () => {
        stop.call(rec);
        setTimeout(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), 5);
      };
    });
    await logged(page, ['say ' + FIRST, 'mic on', 'mic off']);
    await settle(page);
    expect(await log(page)).toHaveLength(3);
    await page.keyboard.press('p');
    await expect.poll(async () => (await log(page)).slice(3)).toEqual(['play 1']);
  });

  test('the page putting another text in place', async ({ reader, page }) => {
    await fakeSound(page);
    await reader.open('spa');
    await reader.runBookmarklet();
    await start(reader);
    await expect(reader.state).toHaveText('● повторюй — йде запис…');
    await page.evaluate(() => document.querySelectorAll('.flr-s').forEach(el => el.closest('p,h1,h2')?.remove()));
    await expect.poll(async () => (await log(page)).slice(1)).toEqual(['mic on', 'mic off']);
    await page.waitForTimeout(600);
    expect(await log(page)).toHaveLength(3);
  });
});

test('M during the recording ends the steps and plays it; P during the repeat plays the last recording, and only that', async ({ reader, page }) => {
  await openPanel(reader);
  await start(reader);
  await logged(page, ['say ' + FIRST, 'mic on']);
  await page.keyboard.press('m');
  const first = ['say ' + FIRST, 'mic on', 'mic off', 'play 1'];
  await logged(page, first);
  await finishPlayback(page);
  await page.keyboard.press('Space');
  const second = [...first, 'say ' + FIRST, 'mic on', 'mic off', 'say ' + FIRST];
  await logged(page, second);
  await page.keyboard.press('p');
  await logged(page, [...second, 'play 2']);
  await finishPlayback(page);
  await settle(page);
  expect(await log(page)).toHaveLength(second.length + 1);
  await neverTogether(page);
});

test('R turned off during the recording: the microphone goes off, and auto-pause goes on without it', async ({ reader, page }) => {
  await openPanel(reader);
  await start(reader);
  await logged(page, ['say ' + FIRST, 'mic on']);
  await page.keyboard.press('r');
  await expect(reader.state).toHaveText('🗣 твоя черга — повторюй');
  await logged(page, ['say ' + FIRST, 'mic on', 'mic off', 'say ' + SECOND]);
  await expect(reader.state).toHaveText('🗣 твоя черга — повторюй');
  expect(await log(page)).toHaveLength(4);
});

test('an empty recording is not compared: the next sentence comes', async ({ reader, page }) => {
  await openPanel(reader);
  await set(page, '__emptyTakes', true);
  await start(reader);
  await logged(page, ['say ' + FIRST, 'mic on', 'mic off', 'say ' + SECOND]);
});

test('a recording that ends by itself (the microphone is unplugged) is still compared, once', async ({ reader, page }) => {
  await openPanel(reader);
  await start(reader);
  await logged(page, ['say ' + FIRST, 'mic on']);
  await page.evaluate(() => (window as any).__recorder.stop());
  await logged(page, cycle(FIRST, 1));
  await page.waitForTimeout(1300); // the pause's own end
  expect(await log(page)).toEqual(cycle(FIRST, 1));
});

for (const [how, refuse, says] of [
  ['refused', (page: Page) => set(page, '__micError', 'Permission denied'), '«Запис у паузі» вимкнено: немає доступу до мікрофона — Permission denied'],
  ['missing in the browser', (page: Page) => set(page, 'MediaRecorder', undefined), '«Запис у паузі» вимкнено: запис голосу не підтримується в цьому браузері'],
] as const) {
  test(`the microphone ${how}: the panel says so, no alert, R is off and auto-pause goes on`, async ({ reader, page }) => {
    const alerts: string[] = [];
    page.on('dialog', d => { alerts.push(d.message()); return d.dismiss(); });
    await openPanel(reader);
    await refuse(page);
    await start(reader);
    const note = reader.panel.locator('.flr-note');
    await expect(note).toHaveText(says);
    await expect(reader.button('recpause')).not.toHaveClass(/flr-on/);
    await expect(reader.state).toHaveText('🗣 твоя черга — повторюй');
    await expect(reader.counter).toHaveText('Речення 3 / 8', { timeout: 8000 });
    await expect(note).toHaveText(says); // still there to be read
    expect(await log(page)).toEqual((await reader.sentences()).slice(0, (await log(page)).length).map(s => 'say ' + s));
    await page.keyboard.press('ArrowLeft');
    await expect(note).toBeHidden();
    expect(alerts).toEqual([]);
    await reader.open('fabulang');
    await reader.runBookmarklet();
    await expect(reader.button('recpause')).toBeEnabled();
    await expect(reader.button('recpause')).not.toHaveClass(/flr-on/);
  });
}

test('the toggle: R on both layouts or its button, remembered; inactive without «Авто-пауза», in «Диктант» and with «Без голосу»', async ({ reader, page }) => {
  await openPanel(reader);
  const button = reader.button('recpause');
  await expect(button).toBeDisabled();
  await expect(reader.keysHint).not.toContainText('R —');
  await page.keyboard.press('r');
  await page.keyboard.press('a');
  await expect(button).toBeEnabled();
  await expect(button).not.toHaveClass(/flr-on/); // R did nothing
  await expect(reader.keysHint).toContainText('A — авто-пауза · R — запис у паузі · S');
  for (const key of ['r', 'R']) { await page.keyboard.press(key); await expect(button).toHaveClass(key === 'r' ? /flr-on/ : /^$/); }
  for (const key of ['к', 'К']) { await reader.pressUkrainian(key, 'KeyR'); await expect(button).toHaveClass(key === 'к' ? /flr-on/ : /^$/); }
  await button.click();
  await expect(button).toHaveClass(/flr-on/);

  await reader.open('fabulang');
  await reader.runBookmarklet();
  await expect(button).toHaveClass(/flr-on/);
  const inactive = async () => {
    await expect(button).toBeDisabled();
    await expect(button).not.toHaveClass(/flr-on/);
    await page.keyboard.press('r');
  };
  await page.keyboard.press('a');
  await inactive();
  await page.keyboard.press('a');
  await page.keyboard.press('n');
  await inactive();
  await expect(reader.keysHint).not.toContainText('R —');
  await page.keyboard.press('n');
  await reader.setMode('Диктант');
  await reader.dictation.press('Escape');
  await inactive();
  await expect(reader.keysHint).not.toContainText('R —');
  await reader.setMode('Читання');
  await expect(button).toBeEnabled();
  await expect(button).toHaveClass(/flr-on/); // kept all along
});

test('with the toggle off auto-pause never asks for the microphone', async ({ reader, page }) => {
  await openPanel(reader);
  await page.keyboard.press('a');
  await page.keyboard.press('Space');
  await logged(page, ['say ' + FIRST, 'say ' + SECOND]);
});

test('with the browser\'s own recorder and microphone: the recording plays to its end, and the microphone is off', async ({ reader, page }) => {
  await page.addInitScript(() => {
    const md = navigator.mediaDevices, get = md.getUserMedia.bind(md), w = window as any;
    w.__streams = []; w.__ended = [];
    md.getUserMedia = async c => { const s = await get(c); w.__streams.push(s); return s; };
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      w.__liveAtPlay = w.__streams.some((s: MediaStream) => s.getTracks().some(t => t.readyState === 'live'));
      this.addEventListener('ended', () => w.__ended.push(this.currentTime));
      return play.call(this);
    };
  });
  await reader.open('fabulang');
  await reader.runBookmarklet();
  await start(reader);
  await expect.poll(() => reader.spoken(), { timeout: 10_000 }).toEqual([FIRST, FIRST, SECOND]);
  const { ended, live } = await page.evaluate(() => ({ ended: (window as any).__ended, live: (window as any).__liveAtPlay }));
  expect(ended).toHaveLength(1);
  expect(ended[0]).toBeGreaterThan(0.8); // a pause of 1.2 s
  expect(live).toBe(false);
});
