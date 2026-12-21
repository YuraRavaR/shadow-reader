import type { Page } from '@playwright/test';

/**
 * A microphone, a recorder and a player under the test's control, and one log of everything heard or recorded, in order
 * (`window.__log`): `mic on`, `mic off`, `say <text>`, `play <n>` (n = which recording), `pause <n>`.
 * A recording's data arrives a moment after it is stopped, as in a browser. A playback lasts until it is paused or
 * `finishPlayback`. With `slowMic` the microphone is given only when the test calls `window.__giveMic()`.
 * A test may also set: `window.__micError` (the microphone is refused with this message), `window.__emptyTakes` (a
 * recorder delivers nothing), `window.__sayFor` (an utterance lasts so many ms, not 200), `window.__playFor` (a playback
 * ends by itself after so many ms).
 * `window.__overlaps` lists every moment the microphone was on together with speech or a playback: always empty.
 */
export async function fakeSound(page: Page, { slowMic = false } = {}) {
  await page.addInitScript(slowMic => {
    const w = window as any, log: string[] = w.__log = [];
    const synth = window.speechSynthesis as any, speak = synth.speak;
    let mics = 0, spoken: any = null; // microphones on; the utterance being spoken
    const overlaps: string[] = w.__overlaps = [];
    const check = (what: string) => { if (mics && (spoken || playing.size)) overlaps.push(what); };
    synth.speak = (u: any) => {
      const end = u.onend;
      const ended = () => { if (spoken === u) spoken = null; end?.(); };
      u.onend = () => { if (w.__sayFor) setTimeout(ended, w.__sayFor - 200); else ended(); };
      spoken = u; log.push('say ' + u.text); check('say ' + u.text);
      speak.call(synth, u);
    };
    synth.cancel = () => { spoken = null; };

    const stream = () => {
      let on = true;
      mics++; log.push('mic on'); check('mic on');
      return { getTracks: () => [{ stop() { if (on) { on = false; mics--; log.push('mic off'); } } }] };
    };
    Object.defineProperty(navigator, 'mediaDevices', { value: {
      getUserMedia: () => w.__micError ? Promise.reject(new Error(w.__micError)) : slowMic ? new Promise(res => { w.__giveMic = () => res(stream()); }) : Promise.resolve(stream()),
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
        setTimeout(() => { this.ondataavailable?.({ data: w.__emptyTakes ? new Blob([]) : wav(this.take) }); this.onstop?.(); }, 30);
      }
    };
    const takeOf = new Map<string, number>(), create = URL.createObjectURL;
    URL.createObjectURL = (b: Blob) => { const url = create.call(URL, b); takeOf.set(url, b.size - 44); return url; };
    const playing: Set<HTMLMediaElement> = w.__playing = new Set();
    HTMLMediaElement.prototype.play = function () {
      playing.add(this); log.push('play ' + takeOf.get(this.src)); check('play');
      if (w.__playFor) setTimeout(() => { if (playing.delete(this)) this.dispatchEvent(new Event('ended')); }, w.__playFor);
      return Promise.resolve();
    };
    HTMLMediaElement.prototype.pause = function () { if (playing.delete(this)) log.push('pause ' + takeOf.get(this.src)); };
  }, slowMic);
}
export const log = (page: Page) => page.evaluate(() => (window as any).__log as string[]);
export const nowPlaying = (page: Page) => page.evaluate(() => (window as any).__playing.size as number);
export const finishPlayback = (page: Page) => page.evaluate(() => {
  const playing: Set<HTMLMediaElement> = (window as any).__playing;
  playing.forEach(a => { playing.delete(a); a.dispatchEvent(new Event('ended')); });
});
/** Long enough for a late playback or utterance to show up in the log. */
export const settle = (page: Page) => page.waitForTimeout(300);
