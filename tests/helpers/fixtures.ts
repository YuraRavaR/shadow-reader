import { test as base, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '..', '..');
const dist = (f: string) => readFileSync(join(root, 'dist', f), 'utf8');
export const USERSCRIPT = dist('shadow-reader.user.js');
export const BOOKMARKLET = decodeURIComponent(dist('bookmarklet.txt').slice('javascript:'.length));

export const URLS = {
  fabulang: 'https://www.fabulang.com/en/en/stories/b1-just-be-confident',
  blog: 'https://blog.example.com/why-playwright',
  docs: 'https://docs.example.dev/locators',
} as const;
type Site = keyof typeof URLS;
const FIXTURE: Record<Site, string> = { fabulang: 'fabulang-story.html', blog: 'blog.html', docs: 'docs.html' };

/**
 * Browser APIs the script depends on are replaced with fakes:
 * - speechSynthesis records what was spoken and "finishes" each utterance after 200 ms;
 * - fetch answers like Google Translate (or MyMemory when window.__googleDown is set).
 */
const MOCKS = () => {
  const w = window as any;
  w.__spoken = [] as string[];
  const voices = [
    { name: 'Samantha', lang: 'en-US', voiceURI: 'samantha' },
    { name: 'Zoe (Premium)', lang: 'en-US', voiceURI: 'zoe' },
    { name: 'Thomas', lang: 'fr-FR', voiceURI: 'thomas' },
  ];
  Object.defineProperty(window, 'speechSynthesis', {
    value: {
      getVoices: () => voices,
      cancel() {}, resume() {}, addEventListener() {},
      speak(u: any) {
        w.__spoken.push(u.text);
        w.__lastUtterance = { voice: u.voice?.name, rate: u.rate };
        setTimeout(() => u.onstart?.(), 5);
        setTimeout(() => u.onend?.(), 200);
      },
    },
  });
  w.SpeechSynthesisUtterance = function (this: any, text: string) { this.text = text; };
  w.fetch = async (url: string) => {
    const q = decodeURIComponent(url.split('q=')[1] ?? '');
    if (url.includes('translate.googleapis.com')) {
      if (w.__googleDown) return { ok: false, status: 429, json: async () => ({}) };
      const dict = q.includes(' ') ? null : [['verb', ['шепотіти', 'прошепотіти']], ['noun', ['шепіт']]];
      return { ok: true, json: async () => [[[`[uk] ${q}`, q]], dict] };
    }
    return { ok: true, json: async () => ({ responseData: { translatedText: `[mm] ${q}` } }) };
  };
};

/** Fake Tampermonkey storage: GM_getValue/GM_setValue backed by a Node-side object (shared across pages). */
export function withGM(script: string, store: Record<string, string>) {
  return `(function(){const __s=${JSON.stringify(store)};
const GM_getValue=(k,d)=>k in __s?__s[k]:d;
const GM_setValue=(k,v)=>{__s[k]=v;window.__gmSet(k,v);};
${script}
})()`;
}

export class Reader {
  constructor(readonly page: Page) {}

  async open(site: Site) {
    await this.page.route(URLS[site], r => r.fulfill({ path: join(__dirname, '..', 'fixtures', FIXTURE[site]), contentType: 'text/html; charset=utf-8' }));
    await this.page.goto(URLS[site]);
  }
  /** Runs the bookmarklet build (opens the panel immediately). */
  runBookmarklet() { return this.page.evaluate(BOOKMARKLET); }
  /** Runs the userscript build (launcher / hotkey mode). */
  runUserscript(script = USERSCRIPT) { return this.page.evaluate(script); }

  sentences() { return this.page.evaluate(() => (window as any).__flr._state.sentences.map((s: any) => s.text) as string[]); }
  spoken() { return this.page.evaluate(() => (window as any).__spoken as string[]); }
  sentence(i: number) { return this.page.locator(`.flr-s[data-i="${i}"]`).first(); }

  get panel() { return this.page.locator('#flr-panel'); }
  get counter() { return this.page.locator('#flr-panel .flr-count'); }
  get state() { return this.page.locator('#flr-panel .flr-state'); }
  get popup() { return this.page.locator('#flr-pop'); }
  get listButton() { return this.page.locator('#flr-panel [data-a=list]'); }
  button(action: string) { return this.page.locator(`#flr-panel [data-a=${action}]`); }

  /** Double-clicks a word inside a sentence (like a user selecting it for translation). */
  async dblclickWord(word: string) {
    const box = await this.page.evaluate(w => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const n = walker.currentNode as Text;
        const i = n.data.search(new RegExp(`\\b${w}\\b`));
        if (i < 0 || n.parentElement?.closest('#flr-panel,#flr-pop')) continue;
        const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1);
        const b = r.getBoundingClientRect();
        return { x: b.left + 2, y: b.top + b.height / 2 };
      }
      throw new Error(`word "${w}" not found`);
    }, word);
    await this.page.mouse.dblclick(box.x, box.y);
  }
}

export const test = base.extend<{ reader: Reader; pageErrors: string[] }>({
  pageErrors: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await use(errors);
    expect(errors, 'uncaught errors in the page').toEqual([]);
  },
  reader: async ({ page, pageErrors }, use) => {
    void pageErrors;
    await page.addInitScript(MOCKS);
    await use(new Reader(page));
  },
});
export { expect };
