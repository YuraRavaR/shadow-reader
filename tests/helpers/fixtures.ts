import { test as base, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '..', '..');
const built = (f: string) => readFileSync(join(root, f), 'utf8');
export const USERSCRIPT = built('dist/shadow-reader.user.js');

const INSTALL_PAGE = built('docs/index.html');
const unescHtml = (s: string) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&amp;/g, '&');
const capture = (text: string, re: RegExp, what: string) => {
  const m = text.match(re);
  if (!m) throw new Error(`${what} not found`);
  return m[1];
};
/** The bookmarklet exactly as the install page offers it: the href of the draggable button. */
export const BOOKMARKLET_URL = unescHtml(capture(INSTALL_PAGE, /<a class="bm" href="([^"]*)"/, 'bookmarklet button in docs/index.html'));
/** …and as the "paste it manually" box shows it. */
export const BOOKMARKLET_TEXT = unescHtml(capture(INSTALL_PAGE, /<textarea[^>]*>([^<]*)<\/textarea>/, 'bookmarklet box in docs/index.html'));
const LOADER = decodeURIComponent(BOOKMARKLET_URL.replace(/^javascript:/, ''));
/** Where the loader fetches the app from (GitHub Pages); tests serve docs/shadow-reader.js instead. */
const PAGES_SCRIPT = capture(LOADER, /'(https:[^'?]+)\?/, 'Pages script URL in the loader');

/** The install page as visitors open it on GitHub Pages; tests serve docs/index.html instead. */
const INSTALL_PAGE_URL = 'https://yuraravar.github.io/shadow-reader/';
export async function openInstallPage(page: Page) {
  await page.route(INSTALL_PAGE_URL, r => r.fulfill({ path: join(root, 'docs', 'index.html'), contentType: 'text/html; charset=utf-8' }));
  await page.goto(INSTALL_PAGE_URL);
}

export const URLS = {
  fabulang: 'https://www.fabulang.com/en/en/stories/b1-just-be-confident',
  blog: 'https://blog.example.com/why-playwright',
  docs: 'https://docs.example.dev/locators',
  /** A Jira page whose test case is shown by an app in an iframe from another site (FRAME_URL). */
  framed: 'https://jira.example.com/jira/software/projects/ONE/apps/zephyr',
  /** A Jira Cloud issue as a logged-in user sees it: editable fields wrapped in inline-edit forms, a comment being edited. */
  jira: 'https://jira.example.com/browse/ONE-42',
  /** A news story with a numbered heading, a title (Sen.), initials and a dialogue tag. */
  news: 'https://news.example.com/politics/race',
  /**
   * A Wikipedia article: footnote markers as superscript reference links, `[1]` after a period or a word; a captioned
   * thumbnail; See also, Notes, References, Further reading and External links after the article.
   */
  wikipedia: 'https://en.wikipedia.org/wiki/Language',
  /** A single-page app: links and Back render another article in place and change the URL with the History API. */
  spa: 'https://app.example.com/articles/one',
  /** A newspaper article: photos with captions and credits, text hidden off-screen or for screen readers, footnotes and "Most viewed". */
  paper: 'https://paper.example.com/lifeandstyle/2026/dec/01/teaching-english-in-japan',
  /** A Fabulang story in German: the site's English instruction box above it, the English translation hidden. */
  fabulangDe: 'https://www.fabulang.com/en/de/stories/b1-statue-taenzer',
  /** A radio programme's transcript: a speaker's name, a line break, the line; double line breaks between the turns. */
  transcript: 'https://radio.example.com/six-minutes/tests',
  /** An essay in nested layout tables (menu, text, footer), its paragraphs separated by double line breaks. */
  essay: 'https://essays.example.com/curiosity.html',
  /** A comment page in layout tables: each comment is a table of its own, its first paragraph straight in a `div`. */
  comments: 'https://forum.example.com/item?id=1',
  /** An article whose paragraphs, menu, captions and footer are all plain `div`s. */
  divs: 'https://magazine.example.com/the-night-train',
  /** Sentences around and over 120 characters: with a link, bold text, a footnote marker, line breaks, numbers, dashes, quotes. */
  long: 'https://longreads.example.com/the-last-train',
  /** A Ukrainian article on a page marked `lang="uk"`, with one English name in it. */
  ukrainian: 'https://magazine.example.com.ua/nichnyi-potiah',
} as const;
type Site = keyof typeof URLS;
/** A place to grab the panel: an edge, a corner or the top row. */
export type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw' | 'top';
const FIXTURE: Record<Site, string> = { fabulang: 'fabulang-story.html', blog: 'blog.html', docs: 'docs.html', framed: 'framed.html', jira: 'jira-issue.html', news: 'news.html', wikipedia: 'wikipedia.html', spa: 'spa.html', paper: 'paper.html', fabulangDe: 'fabulang-de.html', transcript: 'transcript.html', essay: 'essay.html', comments: 'comments.html', divs: 'divs.html', long: 'long-sentences.html', ukrainian: 'ukrainian.html' };
/** The cross-origin iframe on the `framed` page: the text the app can't reach from the top page. */
export const FRAME_URL = 'https://zephyr.example.net/case/ONE-T1040';

/**
 * Browser APIs the script depends on are replaced with fakes:
 * - speechSynthesis logs every utterance it is given (text, voice, rate) and "finishes" each one after 200 ms;
 *   its voices are Samantha, Zoe (Premium) and Thomas, or `window.__voices` when a spec sets it (see `withVoices`);
 * - fetch answers like Google Translate (or MyMemory when window.__googleDown is set; both fail with
 *   window.__translationDown) with the target language and the text, e.g. `[uk] word`, and logs every request.
 *   MyMemory's answer can be replaced with one of MYMEMORY (see `Reader.myMemoryAnswers`).
 */
/** One utterance as the fake speech engine logged it. */
export type Utterance = { text: string; voice?: string; rate: number };
/** One translation request: the languages the app asked for (`auto`: Google detects it) and the text. */
export type TranslationRequest = { api: 'google' | 'mymemory'; from: string; to: string; text: string };
/** The part of MyMemory's answer that says how it went. The service sends its errors with HTTP 200, the text of the error as the translation. */
export type MyMemoryAnswer = { responseData: { translatedText: string }; responseStatus: number | string; responseDetails: string; quotaFinished: boolean | null };
const myMemoryError = (responseStatus: number | string, text: string, quotaFinished: boolean | null): MyMemoryAnswer =>
  ({ responseData: { translatedText: text }, responseStatus, responseDetails: text, quotaFinished });
const QUOTA_TEXT = 'MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY.';
/** MyMemory's answers other than a plain translation. */
export const MYMEMORY = {
  /** An error, as the service sends it: the status is a string. */
  error: myMemoryError('403', "'XX' IS AN INVALID TARGET LANGUAGE . EXAMPLE: LANGPAIR=EN|IT", null),
  /** The daily quota is used up, said by the status alone, the flag alone or the text alone. */
  quotaStatus: myMemoryError('429', 'TOO MANY REQUESTS', null),
  quotaFlag: myMemoryError(200, 'NO QUERY SPECIFIED', true),
  quotaText: myMemoryError('200', QUOTA_TEXT, null),
  /** A translation whose status is a string. */
  stringStatus: { responseData: { translatedText: 'прошепотів' }, responseStatus: '200', responseDetails: '', quotaFinished: false },
} satisfies Record<string, MyMemoryAnswer>;
/** One voice of the fake speech engine. */
export type FakeVoice = { name: string; lang: string; voiceURI: string };

const MOCKS = () => {
  const w = window as any;
  w.__utterances = [] as Utterance[];
  w.__translations = [] as TranslationRequest[];
  const voices: FakeVoice[] = [
    { name: 'Samantha', lang: 'en-US', voiceURI: 'samantha' },
    { name: 'Zoe (Premium)', lang: 'en-US', voiceURI: 'zoe' },
    { name: 'Thomas', lang: 'fr-FR', voiceURI: 'thomas' },
  ];
  Object.defineProperty(window, 'speechSynthesis', {
    value: {
      getVoices: () => w.__voices ?? voices,
      cancel() {}, resume() {}, addEventListener() {},
      speak(u: any) {
        w.__utterances.push({ text: u.text, voice: u.voice?.name, rate: u.rate });
        setTimeout(() => u.onstart?.(), 5);
        setTimeout(() => u.onend?.(), 200);
      },
    },
  });
  w.SpeechSynthesisUtterance = function (this: any, text: string) { this.text = text; };
  w.fetch = async (url: string) => {
    const q = decodeURIComponent(url.split('q=')[1] ?? ''), params = new URL(url).searchParams;
    const google = url.includes('translate.googleapis.com');
    const [from, to] = google ? [params.get('sl')!, params.get('tl')!] : params.get('langpair')!.split('|');
    w.__translations.push({ api: google ? 'google' : 'mymemory', from, to, text: q });
    if (w.__translationDown) return { ok: false, status: 503, json: async () => ({}) };
    if (google) {
      if (w.__googleDown) return { ok: false, status: 429, json: async () => ({}) };
      const dict = q.includes(' ') ? null : [['verb', ['шепотіти', 'прошепотіти']], ['noun', ['шепіт']]];
      return { ok: true, json: async () => [[[`[${to}] ${q}`, q]], dict] };
    }
    const good: MyMemoryAnswer = { responseData: { translatedText: `[mm] ${q}` }, responseStatus: 200, responseDetails: '', quotaFinished: false };
    return { ok: true, json: async () => w.__myMemoryAnswer ?? good };
  };
};

/** Replaces the fake engine's voices for this page (call before `reader.open`). */
export function withVoices(page: Page, voices: FakeVoice[]) {
  return page.addInitScript(vs => { (window as any).__voices = vs; }, voices);
}

/** Fake Tampermonkey storage: GM_getValue/GM_setValue backed by a Node-side object (shared across pages). */
export function withGM(script: string, store: Record<string, string>) {
  return `(function(){const __s=${JSON.stringify(store)};
const GM_getValue=(k,d)=>k in __s?__s[k]:d;
const GM_setValue=(k,v)=>{__s[k]=v;window.__gmSet(k,v);};
${script}
})()`;
}

export class Reader {
  /** How many times the page requested the app script from Pages. */
  scriptRequests = 0;
  private pagesRouted = false;

  constructor(readonly page: Page) {}

  /**
   * Opens a test page. `strictCsp` serves it with `Content-Security-Policy: script-src 'self'`,
   * like GitHub: the page then refuses scripts from other origins, including the app on Pages.
   */
  async open(site: Site, { strictCsp = false } = {}) {
    const headers: Record<string, string> = strictCsp ? { 'Content-Security-Policy': "script-src 'self'" } : {};
    await this.page.route(URLS[site], r => r.fulfill({ path: join(__dirname, '..', 'fixtures', FIXTURE[site]), contentType: 'text/html; charset=utf-8', headers }));
    if (site === 'framed') await this.page.route(FRAME_URL, r => r.fulfill({ path: join(__dirname, '..', 'fixtures', 'framed-case.html'), contentType: 'text/html; charset=utf-8' }));
    await this.page.goto(URLS[site]);
  }
  /**
   * Clicks the bookmarklet and waits until the panel is open (loading is asynchronous).
   */
  async runBookmarklet() {
    await this.clickBookmarklet();
    await expect(this.panel.locator('.flr-top')).toBeVisible();
  }
  /**
   * Clicks the bookmarklet without waiting for the result: runs the loader from the install page,
   * with the Pages script served from the local build. page.evaluate is exempt from the page's CSP,
   * as a real bookmarklet is, while the <script src> the loader injects is still subject to it.
   */
  async clickBookmarklet() {
    if (!this.pagesRouted) {
      this.pagesRouted = true;
      await this.page.route(u => u.origin + u.pathname === PAGES_SCRIPT, r => { // any query string
        this.scriptRequests++;
        return r.fulfill({ path: join(root, 'docs', 'shadow-reader.js'), contentType: 'text/javascript; charset=utf-8' });
      });
    }
    await this.page.evaluate(LOADER);
  }
  /** Runs the userscript build (launcher / hotkey mode). */
  runUserscript(script = USERSCRIPT) { return this.page.evaluate(script); }

  sentences() { return this.page.evaluate(() => (window as any).__flr._state.sentences.map((s: any) => s.text) as string[]); }
  /** Every utterance given to the speech engine so far, in order: text, voice and rate. */
  utterances() { return this.page.evaluate(() => (window as any).__utterances as Utterance[]); }
  /** Every translation request so far, in order: the API, the language pair and the text. */
  translations() { return this.page.evaluate(() => (window as any).__translations as TranslationRequest[]); }
  /** Google is unavailable from now on, and MyMemory gives this answer to every request (without one: a translation). */
  myMemoryAnswers(answer?: MyMemoryAnswer) {
    return this.page.evaluate(a => { Object.assign(window, { __googleDown: true, __myMemoryAnswer: a }); }, answer);
  }
  /** The texts of every utterance so far, in order. */
  async spoken() { return (await this.utterances()).map(u => u.text); }
  /** Moves the speed slider to `rate` (the panel replays the current sentence, as after a real drag). */
  setSpeed(rate: number) {
    return this.page.locator('#flr-panel [data-a=rate]').evaluate((el: HTMLInputElement, r) => {
      el.value = String(r);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, rate);
  }
  sentence(i: number) { return this.page.locator(`.flr-s[data-i="${i}"]`).first(); }
  /**
   * Whether sentence i can be read on the page: every piece of it has a visible text colour.
   * («Без тексту» blurs the article by making the text transparent with only a blurred shadow left.)
   */
  readable(i: number) {
    return this.page.locator(`.flr-s[data-i="${i}"]`).evaluateAll(els => els.every(el => {
      const color = getComputedStyle(el).color;
      return !color.startsWith('rgba') || parseFloat(color.split(',')[3]) > 0;
    }));
  }

  get panel() { return this.page.locator('#flr-panel'); }
  get counter() { return this.page.locator('#flr-panel .flr-count'); }
  get state() { return this.page.locator('#flr-panel .flr-state'); }
  get popup() { return this.page.locator('#flr-pop'); }
  /** The sentence as the panel shows it. */
  get text() { return this.page.locator('#flr-panel .flr-text'); }
  /** The sentence translation (T) in the panel. */
  get translation() { return this.page.locator('#flr-panel .flr-tr'); }
  /** The practice mode select: «Читання», «Без тексту», … (inside «Налаштування»). */
  get mode() { return this.page.locator('#flr-panel [data-a=mode]'); }
  /** The «Налаштування» section (⚙ / O): mode, voice, speed and pause. */
  get settings() { return this.page.locator('#flr-panel .flr-set'); }
  /** The top row of the panel: counter, mode, version, state. */
  get top() { return this.page.locator('#flr-panel .flr-top'); }
  /** Opens «Налаштування» with ⚙ unless it is already open. */
  async openSettings() {
    if (!(await this.settings.isVisible())) await this.button('settings').click();
    await expect(this.settings).toBeVisible();
  }
  /** Picks a practice mode in «Налаштування», as a user would (the section stays open). */
  async setMode(label: string) {
    await this.openSettings();
    await this.mode.selectOption({ label });
  }
  get keysHint() { return this.page.locator('#flr-panel .flr-keys'); }
  /** «Диктант»: the field to type what you heard. */
  get dictation() { return this.page.locator('#flr-panel .flr-in'); }
  /** «Диктант»: the original sentence shown under the result after the check. */
  get original() { return this.page.locator('#flr-panel .flr-orig'); }
  /**
   * «Диктант»: the checked words as the panel shows them, e.g.
   * `['ok:I'd', 'missing:love', 'extra:very', 'typo:wrk→work']`.
   */
  result() {
    return this.page.locator('#flr-panel .flr-result .flr-w').evaluateAll(els => els.map(el => {
      const kind = ['ok', 'missing', 'extra', 'typo'].find(k => el.classList.contains('flr-' + k));
      if (kind !== 'typo') return `${kind}:${el.textContent}`;
      return `typo:${el.querySelector('.flr-bad')!.textContent}→${el.querySelector('.flr-fix')!.textContent}`;
    }));
  }
  /** The panel's rectangle as the browser lays it out. */
  async panelBox() {
    const box = await this.panel.boundingBox();
    if (!box) throw new Error('the panel is not shown');
    return box;
  }
  /**
   * Drags the panel with the mouse: by an edge (`n`, `s`, `e`, `w`), a corner (`ne`, `nw`, `se`, `sw`) or
   * its top row (`top`, the counter's end, away from ✕), by dx, dy pixels. Returns the point where the drag ended.
   */
  async dragPanel(from: Handle, dx: number, dy: number) {
    const b = await this.panelBox();
    let x = b.x + b.width / 2, y = b.y + b.height / 2;
    if (from === 'top') {
      const t = (await this.top.boundingBox())!;
      x = t.x + 20; y = t.y + t.height / 2;
    } else {
      if (from.includes('n')) y = b.y + 1;
      if (from.includes('s')) y = b.y + b.height - 1;
      if (from.includes('w')) x = b.x + 1;
      if (from.includes('e')) x = b.x + b.width - 1;
    }
    await this.page.mouse.move(x, y);
    await this.page.mouse.down();
    await this.page.mouse.move(x + dx, y + dy, { steps: 6 });
    await this.page.mouse.up();
    return { x: x + dx, y: y + dy };
  }
  /** The mouse cursor the page shows at a point (e.g. `ns-resize` near the panel's top edge). */
  cursorAt(x: number, y: number) {
    return this.page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)!).cursor, [x, y]);
  }

  get listButton() { return this.page.locator('#flr-panel [data-a=list]'); }
  button(action: string) { return this.page.locator(`#flr-panel [data-a=${action}]`); }

  /**
   * Presses a key as on the Ukrainian layout, e.g. 'м' for the V key: Playwright's keyboard only knows
   * the US layout, so the keydown the browser would send is dispatched directly.
   */
  pressUkrainian(key: string, code: string) {
    return this.page.evaluate(([key, code]) =>
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true })), [key, code]);
  }

  /** Selects `phrase` in a sentence on the page by dragging the mouse across it (scrolled into view first). */
  async dragOver(phrase: string) {
    const { from, to } = await this.page.evaluate(phrase => {
      const n = [...document.querySelectorAll('.flr-s')].map(s => s.firstChild as Text).find(t => t.data.includes(phrase));
      if (!n) throw new Error(`phrase "${phrase}" not found in a sentence`);
      n.parentElement!.scrollIntoView({ block: 'center' });
      const i = n.data.indexOf(phrase), r = document.createRange();
      r.setStart(n, i); r.setEnd(n, i + phrase.length);
      const b = r.getBoundingClientRect();
      return { from: { x: b.left + 1, y: b.top + b.height / 2 }, to: { x: b.right - 1, y: b.top + b.height / 2 } };
    }, phrase);
    await this.page.mouse.move(from.x, from.y);
    await this.page.mouse.down();
    await this.page.mouse.move(to.x, to.y, { steps: 5 });
    await this.page.mouse.up();
  }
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
  /**
   * Double-clicks a word in the panel (`dblclickWord` skips the panel): the first visible place that shows it, or
   * only inside `within`, e.g. `.flr-orig`. Not in a text field: there the word is part of the field's value.
   */
  async dblclickPanelWord(word: string, within = '') {
    const box = await this.panel.evaluate((panel, [w, within]) => {
      const root = within ? panel.querySelector(within)! : panel;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const n = walker.currentNode as Text;
        const i = n.data.search(new RegExp(`(?<![\\p{L}\\p{N}])${w}(?![\\p{L}\\p{N}])`, 'u')); // also Ukrainian words
        if (i < 0 || !n.parentElement?.checkVisibility()) continue;
        const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1);
        const b = r.getBoundingClientRect();
        return { x: b.left + 2, y: b.top + b.height / 2 };
      }
      throw new Error(`word "${w}" not found in the panel`);
    }, [word, within]);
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
