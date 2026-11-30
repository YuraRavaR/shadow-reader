// First look at a site: open it in a new tab, click the bookmark, report how the text was split.
//   node exploratory/tools/probe.cjs <url> <screenshot-name> [regex to list matching sentences]
// INJECT=1: if the site's CSP blocks the loader, run the live script directly (what Tampermonkey would see),
// so splitting can still be checked there.
const [url, name, grep] = process.argv.slice(2);
const PAGES_SCRIPT = 'https://yuraravar.github.io/shadow-reader/shadow-reader.js';

require('./sr.cjs').run(async ({ out, tab, bookmark, st, sentences, shot }) => {
  const p = await tab(url, { reuse: false });
  out.title = await p.title();
  out.lang = await p.evaluate(() => document.documentElement.lang);
  await bookmark(p);
  const s0 = await st(p);
  out.state = { loaded: s0.loaded !== false, version: s0.version, count: s0.count, errs: s0.errs, dialogs: s0.dialogs };
  if (s0.loaded === false) {
    if (!process.env.INJECT) return;
    const src = await (await fetch(PAGES_SCRIPT + '?t=' + Date.now())).text();
    out.injected = 'loader blocked -> live script injected directly (as Tampermonkey would)';
    await p.evaluate(src);
    await p.waitForTimeout(1500);
  }
  const s = await sentences(p);
  out.n = s.length;
  out.first = s.slice(0, 8);
  out.last = s.slice(-4);
  out.short = s.filter(x => x.length < 25).slice(0, 15);          // headings, captions, broken fragments
  out.long = s.filter(x => x.length > 350).map(x => x.slice(0, 120) + '…(' + x.length + ')').slice(0, 5);
  out.footnotes = s.filter(x => /\[\d+\]|^\d+\]|\[$/.test(x)).slice(0, 5);
  if (grep) out.grep = s.filter(x => new RegExp(grep).test(x)).slice(0, 12);
  out.voice = await p.$eval('#flr-panel [data-a=voice]', e => e.selectedOptions[0] && e.selectedOptions[0].textContent);
  await shot(p, name);
});
