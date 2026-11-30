// Confirms what the CSP header analysis can't settle, with the real loader:
//   node exploratory/tools/loader-check.cjs bookmarklet <url>   — the install page's loader (github.io), as a bookmark click
//   node exploratory/tools/loader-check.cjs jsdelivr <url>      — the same loader pointed at the jsDelivr copy (@main)
//   node exploratory/tools/loader-check.cjs select <url> <css>  — select the text of <css> (no text found otherwise),
//                                                                then inject: are the selected sentences read?
const { chromium } = require('playwright');
const { LOADER, PROBE } = require('./sr.cjs');
const { liveScript } = require('./batch.cjs');
const [mode, url, css] = process.argv.slice(2);

(async () => {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
  const p = await browser.contexts()[0].newPage();
  const out = { mode, url };
  try {
    await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await p.waitForTimeout(3500);
    await p.evaluate(PROBE);
    if (mode === 'select') {
      out.selected = await p.evaluate(css => {
        const els = Array.from(document.querySelectorAll(css)).slice(0, 3);
        if (!els.length) return null;
        const r = document.createRange(); r.setStartBefore(els[0]); r.setEndAfter(els[els.length - 1]);
        getSelection().removeAllRanges(); getSelection().addRange(r);
        return getSelection().toString().slice(0, 200);
      }, css);
      await p.evaluate((await liveScript()).src);
    } else {
      const loader = mode === 'jsdelivr' ? LOADER.replace('https://yuraravar.github.io/shadow-reader/shadow-reader.js', 'https://cdn.jsdelivr.net/gh/YuraRavaR/shadow-reader@main/docs/shadow-reader.js') : LOADER;
      await p.evaluate(loader);
    }
    await p.waitForTimeout(3000);
    out.result = await p.evaluate(() => {
      const f = window.__flr, S = f && f._state;
      return { loaded: !!f, version: f && f.version, n: S && S.sentences.length, first: S && S.sentences.slice(0, 4).map(s => s.text.slice(0, 80)),
        wrapped: document.querySelectorAll('.flr-s').length, dialogs: window.__dialogs, errs: window.__errs.slice(0, 3) };
    });
    if (out.result.n) {
      await p.evaluate(() => { window.__utt.length = 0; });
      await p.keyboard.press(' ');
      await p.waitForTimeout(1200);
      out.spoken = await p.evaluate(() => window.__utt.map(u => u.text.slice(0, 80) + ' [' + u.voice + ']'));
      await p.keyboard.press(' ');
    }
  } catch (e) { out.error = e.message.split('\n')[0]; }
  console.log(JSON.stringify(out, null, 1));
  await p.close();
  process.exit(0);
})();
