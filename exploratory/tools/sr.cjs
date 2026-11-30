// Helpers for an exploratory session: drive the Chrome started by chrome.sh (CDP :9333) with the live bookmarklet.
// Usage from a script in this folder:
//   require('./sr.cjs').run(async ({ out, tab, bookmark, st, sentences, utt, shot, key }) => { out.x = ...; });
// `out` is printed as JSON at the end (also when a step throws, so partial results are kept).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const SHOTS = path.join(__dirname, '..', '.out'); // git-ignored
fs.mkdirSync(SHOTS, { recursive: true });

// The loader exactly as the install page offers it (the href of the draggable button).
const html = fs.readFileSync(path.join(ROOT, 'docs/index.html'), 'utf8');
const href = html.match(/<a class="bm" href="([^"]*)"/)[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&amp;/g, '&');
const LOADER = decodeURIComponent(href.replace(/^javascript:/, ''));

// Speech probe: keeps the real engine, logs text/voice/rate and start/end/error times into window.__utt;
// collects errors into window.__errs and alert/confirm messages into window.__dialogs (alerts are not shown).
const PROBE = () => {
  const w = window;
  if (w.__probe) return;
  w.__probe = true;
  w.__utt = []; w.__errs = []; w.__dialogs = [];
  const ss = w.speechSynthesis;
  const orig = ss.speak.bind(ss);
  ss.speak = u => {
    const rec = { text: u.text, voice: u.voice && u.voice.name, lang: u.lang, rate: u.rate, t: Math.round(performance.now()) };
    w.__utt.push(rec);
    u.addEventListener('start', () => { rec.start = Math.round(performance.now()); });
    u.addEventListener('end', () => { rec.end = Math.round(performance.now()); });
    u.addEventListener('error', e => { rec.err = e.error; });
    return orig(u);
  };
  const ce = console.error.bind(console);
  console.error = (...a) => { w.__errs.push('console.error: ' + a.map(String).join(' ').slice(0, 300)); ce(...a); };
  w.addEventListener('error', e => w.__errs.push('error: ' + (e.message || (e.target && e.target.src) || e.type)), true);
  w.addEventListener('unhandledrejection', e => w.__errs.push('rejection: ' + String(e.reason).slice(0, 300)));
  w.alert = m => { w.__dialogs.push('alert: ' + m); };
  w.confirm = m => { w.__dialogs.push('confirm: ' + m); return true; };
};

/** A tab already open at `url` (unless reuse is false), or a new one. */
async function tab(ctx, url, { reuse = true } = {}) {
  if (reuse) {
    const p = ctx.pages().find(p => p.url().startsWith(url.split('#')[0]));
    if (p) return p;
  }
  const p = await ctx.newPage();
  await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await p.waitForTimeout(2500);
  return p;
}
/** Clicks the bookmark: evaluates the loader in the page (exempt from the page's CSP, like a real bookmarklet). */
async function bookmark(page) {
  await page.evaluate(PROBE);
  await page.evaluate(LOADER);
  await page.waitForTimeout(2500);
}
/** The app's state and what the panel shows. `loaded: false` when the app is not on the page. */
const st = page => page.evaluate(() => {
  const f = window.__flr, S = f && f._state, p = document.getElementById('flr-panel');
  if (!S) return { loaded: false, dialogs: window.__dialogs, errs: window.__errs };
  return {
    version: f.version, n: S.sentences.length, cur: S.cur, mode: S.mode, speaking: S.speaking, waiting: S.waiting,
    rate: S.rate, auto: S.auto, slow: S.slowFirst, revealed: S.revealed,
    count: p && p.querySelector('.flr-count').textContent, state: p && p.querySelector('.flr-state').textContent,
    text: p && p.querySelector('.flr-text').textContent.slice(0, 160), visible: !!p && getComputedStyle(p).display !== 'none',
    errs: window.__errs, dialogs: window.__dialogs,
  };
});
const sentences = page => page.evaluate(() => window.__flr._state.sentences.map(s => s.text));
const utt = page => page.evaluate(() => window.__utt);
const shot = (page, name, opts = {}) => page.screenshot({ path: path.join(SHOTS, name + '.png'), ...opts });
const key = (page, k) => page.keyboard.press(k);

async function run(fn) {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
  const ctx = browser.contexts()[0];
  const out = {};
  try {
    const r = await fn({ out, ctx, browser, tab: (u, o) => tab(ctx, u, o), bookmark, st, sentences, utt, shot, key });
    console.log(JSON.stringify(r === undefined ? out : r, null, 1));
  } catch (e) {
    console.log('PARTIAL', JSON.stringify(out, null, 1));
    console.log('ERROR', e.message.split('\n')[0]);
  }
  process.exit(0); // disconnect only: the browser and its tabs keep running
}
module.exports = { run, LOADER, PROBE };
