// Deeper checks on one site, one scenario per run; the live script is injected (as in batch.cjs).
//   node exploratory/tools/deep.cjs <scenario> <url> <name> [arg]
// Scenarios:
//   charters  — shortcuts vs the site's own, «Без тексту», «Диктант» focus, «Спершу повільно» timings, «Мої слова»
//               (+ clipboard), end of text, popup at the left/top/right edges and above the panel, a 1024 px window,
//               persistence across a reload (the one extra page load)
//   spa       — open, → →, click the link whose text matches [arg] (client-side navigation), Space/→, open again
//   infinite  — scroll to the bottom 4 times: does newly loaded content get sentences? does opening again pick it up?
//   iframe    — the article is inside an <iframe>: what is found in the top page, and can the frame be read?
//   sticky    — a sentence hidden under a sticky header: does → / ← bring it out from under the header?
//   long      — very long page: time to wrap, sentence count, time per key press
//   edges     — the translation popup at the left/top/right edges and above the panel, at 1366 and 1024 px
//   rates     — speech duration of one sentence at 0.5/0.7/0.9/1.0 for the main voices (finding 6)
// Writes exploratory/.out/deep-<name>-<scenario>.json and screenshots deep-<name>-*.png.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { PROBE } = require('./sr.cjs');
const { CONSENT, HL, ST, OVERLAYS, liveScript } = require('./batch.cjs');

const OUT = path.join(__dirname, '..', '.out');
const [scenario, url, name, arg] = process.argv.slice(2);
const out = { scenario, url, name, when: new Date().toISOString() };
const shot = (p, n) => p.screenshot({ path: path.join(OUT, `deep-${name}-${n}.png`) });
const wait = (p, ms) => p.waitForTimeout(ms);
const utt = p => p.evaluate(() => window.__utt);
const clearUtt = p => p.evaluate(() => { window.__utt.length = 0; });
const stopIfSpeaking = async p => { if ((await p.evaluate(ST)).speaking) await p.keyboard.press(' '); await wait(p, 200); };
const panelState = p => p.evaluate(() => { const q = s => document.querySelector('#flr-panel ' + s); const S = window.__flr._state;
  return { count: q('.flr-count').textContent, state: q('.flr-state').textContent, text: q('.flr-text').textContent.slice(0, 120), cur: S.cur, n: S.sentences.length,
    mode: S.mode, rate: S.rate, slow: S.slowFirst, auto: S.auto, revealed: S.revealed, speaking: S.speaking, url: S.url,
    active: document.activeElement && (document.activeElement.tagName.toLowerCase() + (document.activeElement.className ? '.' + String(document.activeElement.className).split(' ')[0] : '')) }; });

async function open(ctx, u, src) {
  const p = await ctx.newPage();
  await p.goto(u, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await wait(p, 4000);
  for (const f of p.frames()) {
    try { const b = f.getByRole('button', { name: CONSENT }).first(); if (await b.isVisible({ timeout: 300 })) { out.consent = (await b.innerText()).trim(); await b.click({ timeout: 2500 }); await wait(p, 1500); break; } } catch (e) {}
  }
  await inject(p, src);
  return p;
}
async function inject(p, src) {
  await p.evaluate(PROBE);
  const t = Date.now();
  await p.evaluate(src);
  out.injectMs = out.injectMs || Date.now() - t;
  await p.waitForFunction(() => { const v = document.querySelector('#flr-panel [data-a=voice]'); return v && v.options.length; }, null, { timeout: 5000 }).catch(() => {});
  await wait(p, 500);
}
// click the visible middle of sentence i (outside links); returns false if it can't be clicked
async function clickSentence(p, i) {
  const pt = await p.evaluate(i => {
    const S = window.__flr._state, e = S.sentences[i] && S.sentences[i].els.find(x => !x.closest('a,button,label,summary'));
    if (!e) return null;
    e.scrollIntoView({ block: 'center' });
    const rc = Array.from(e.getClientRects()).find(q => q.width > 10);
    return rc && { x: rc.left + Math.min(rc.width / 2, 25), y: rc.top + rc.height / 2 };
  }, i);
  if (!pt) return false;
  await p.mouse.click(pt.x, pt.y);
  await wait(p, 600);
  return true;
}
// a word of 4+ letters in a sentence, chosen by `how` (left | right | any), scrolled to `y` px from the top
async function wordAt(p, how, y) {
  return p.evaluate(({ how, y }) => {
    const S = window.__flr._state, cands = [];
    S.sentences.slice(0, 400).forEach(s => s.els.forEach(e => {
      if (e.closest('a,button,code')) return;
      const tn = e.firstChild; if (!tn || tn.nodeType !== 3) return;
      const re = /\p{L}{4,}/gu; let m;
      while ((m = re.exec(tn.data))) {
        const rg = document.createRange(); rg.setStart(tn, m.index); rg.setEnd(tn, m.index + m[0].length);
        const r = rg.getBoundingClientRect(); if (r.width) cands.push({ word: m[0], left: r.left, right: r.right, absTop: r.top + scrollY, h: r.height });
      }
    }));
    if (!cands.length) return null;
    cands.sort((a, b) => how === 'left' ? a.left - b.left : how === 'right' ? b.right - a.right : 0);
    const c = cands[0];
    window.scrollTo(0, c.absTop - y);
    const top = c.absTop - scrollY;
    return { word: c.word, x: (c.left + c.right) / 2, y: top + c.h / 2, top: Math.round(top), left: Math.round(c.left), right: Math.round(c.right) };
  }, { how, y });
}
async function popupAt(p, w) {
  if (!w) return { noWord: true };
  await wait(p, 900); // let the scroll (and its scroll event, which closes the popup) settle first
  await p.mouse.dblclick(w.x, w.y);
  await p.waitForFunction(() => { const b = document.querySelector('#flr-pop .flr-pop-b'); return b && !/перекладаю/.test(b.textContent); }, null, { timeout: 8000 }).catch(() => {});
  return p.evaluate(w => {
    const pop = document.getElementById('flr-pop'); if (!pop || pop.style.display === 'none') return { word: w.word, shown: false };
    const r = pop.getBoundingClientRect(), pn = document.getElementById('flr-panel').getBoundingClientRect();
    return { word: w.word, wordAt: [w.left, w.top], pop: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)],
      inViewport: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, overPanel: r.bottom > pn.top && r.top < pn.bottom && r.right > pn.left && r.left < pn.right,
      coversWord: r.top < w.top + 18 && r.bottom > w.top && r.left < w.right && r.right > w.left, body: pop.querySelector('.flr-pop-b').textContent.slice(0, 60) };
  }, w);
}
async function keyListeners(p) {
  const cdp = await p.context().newCDPSession(p);
  const res = {};
  for (const [label, expr] of [['window', 'window'], ['document', 'document'], ['body', 'document.body']]) {
    const { result } = await cdp.send('Runtime.evaluate', { expression: expr });
    const { listeners } = await cdp.send('DOMDebugger.getEventListeners', { objectId: result.objectId });
    res[label] = listeners.filter(l => /^key/.test(l.type)).map(l => l.type + (l.useCapture ? '(capture)' : ''));
  }
  await cdp.detach();
  return res;
}

const scenarios = {
  async charters(ctx, src) {
    const p = await open(ctx, url, src);
    const r = out.charters = {};
    r.start = await panelState(p);
    r.onOpenHl = await p.evaluate(HL); // is sentence 1 under the panel when the panel opens?

    // 7. the page's own key listeners, and whether our keys leak to the page
    r.listeners = await keyListeners(p);
    const before = await p.evaluate(() => ({ url: location.href, y: scrollY, dialogs: document.querySelectorAll('dialog[open],[role=dialog]:not([hidden])').length }));
    r.keys = {};
    for (const k of ['a', 'a', 's', 's', 't', 't', 'l', 'l', 'v', 'ArrowRight', 'ArrowLeft', 'f', 'j', 'k', '/', '?']) {
      await p.keyboard.press(k);
      await wait(p, 250);
      const now = await p.evaluate(() => ({ url: location.href, y: scrollY, dialogs: document.querySelectorAll('dialog[open],[role=dialog]:not([hidden])').length, active: document.activeElement && document.activeElement.tagName }));
      if (now.url !== before.url || now.dialogs !== before.dialogs || now.active !== 'BODY') r.keys[k] = now;
    }
    await stopIfSpeaking(p);
    r.afterKeys = await panelState(p);

    // 3. «Без тексту»: V reveals the current sentence only; → hides again
    await p.selectOption('#flr-panel [data-a=mode]', 'no-text');
    await p.keyboard.press(' '); await wait(p, 300);
    const hid = await panelState(p);
    await p.keyboard.press('v'); await wait(p, 200);
    const rev = await panelState(p);
    await p.keyboard.press('ArrowRight'); await wait(p, 300);
    const nxt = await panelState(p);
    r.noText = { hidden: hid.text, afterV: rev.revealed && rev.text, afterNext: nxt.text };
    await stopIfSpeaking(p);

    // «Диктант»: focus on switch; Enter / Enter; focus after Esc + click and after → (finding 8)
    await p.selectOption('#flr-panel [data-a=mode]', 'dictation'); await wait(p, 400);
    const d = r.dictation = { onSwitch: (await panelState(p)).active };
    await p.keyboard.type('something completely different here'); await p.keyboard.press('Enter'); await wait(p, 300);
    d.result = await p.evaluate(() => document.querySelector('#flr-panel .flr-result').textContent.slice(0, 160));
    await p.keyboard.press('Enter'); await wait(p, 400);
    d.afterEnterEnter = await panelState(p);
    await p.keyboard.press('Escape'); await wait(p, 200);
    await clickSentence(p, 5);
    d.afterClick = (await panelState(p)).active;
    await p.keyboard.press('ArrowRight'); await wait(p, 300);
    d.afterArrow = (await panelState(p)).active;
    await stopIfSpeaking(p);
    await p.selectOption('#flr-panel [data-a=mode]', 'reading'); await wait(p, 300);

    // 4. «Спершу повільно»: two passes, rates and durations
    await clickSentence(p, 2); await stopIfSpeaking(p);
    await clearUtt(p);
    await p.keyboard.press('s'); await p.keyboard.press(' ');
    await p.waitForFunction(() => window.__utt.length >= 2 && window.__utt[1].end, null, { timeout: 30000 }).catch(() => {});
    r.slow = (await utt(p)).map(u => ({ rate: u.rate, voice: u.voice, ms: u.end && u.start ? u.end - u.start : null, gapAfterPrev: null, start: u.start, end: u.end, text: u.text.slice(0, 50) }));
    if (r.slow[1] && r.slow[0].end) r.slow[1].gapAfterPrev = r.slow[1].start - r.slow[0].end;
    await p.keyboard.press('s');
    await stopIfSpeaking(p);

    // 5. «Мої слова»: save a word, list it, copy the prompt, remove it
    await p.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(p.url()).origin }).catch(() => {});
    const w = await wordAt(p, 'any', 300);
    r.words = { popup: await popupAt(p, w) };
    await p.click('#flr-pop .flr-save').catch(e => { r.words.saveErr = e.message.slice(0, 80); });
    r.words.saveBtn = await p.textContent('#flr-pop .flr-save').catch(() => null);
    await p.mouse.click(3, 300); await p.keyboard.press('l'); await wait(p, 300);
    r.words.list = await p.evaluate(() => document.querySelector('#flr-panel .flr-items').innerText.slice(0, 200));
    await p.click('#flr-panel [data-a=copy]'); await wait(p, 500);
    r.words.copyBtn = await p.textContent('#flr-panel [data-a=copy]');
    r.words.clipboard = await p.evaluate(() => navigator.clipboard.readText().catch(e => 'ERR ' + e.message)).then(t => t.slice(0, 400));
    await p.click('#flr-panel .flr-li button').catch(() => {});
    r.words.afterRemove = await p.evaluate(() => document.querySelector('#flr-panel .flr-items').innerText.slice(0, 80));
    await p.keyboard.press('l');
    await shot(p, 'words');

    // finding 11: the last sentence, then →
    const n = (await p.evaluate(ST)).n;
    await clickSentence(p, n - 1);
    await p.waitForFunction(() => !window.__flr._state.speaking, null, { timeout: 20000 }).catch(() => {});
    const atEnd = await panelState(p);
    await clearUtt(p);
    await p.keyboard.press('ArrowRight'); await wait(p, 500);
    r.end = { state: atEnd.state, count: atEnd.count, afterNext: (await panelState(p)).count, replayed: (await utt(p)).length };
    await stopIfSpeaking(p);

    // popup at the edges and above the panel
    r.popup = {
      left: await popupAt(p, await wordAt(p, 'left', 200)),
      top: await popupAt(p, await wordAt(p, 'any', 4)),
      right: await popupAt(p, await wordAt(p, 'right', 250)),
    };
    const panelTop = await p.evaluate(() => document.getElementById('flr-panel').getBoundingClientRect().top);
    r.popup.abovePanel = await popupAt(p, await wordAt(p, 'any', panelTop - 30));
    await shot(p, 'popup-above-panel');
    await p.mouse.click(3, 300);

    // a 1024 px wide window
    const vp = p.viewportSize() || await p.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    await p.setViewportSize({ width: 1024, height: 700 }); await wait(p, 600);
    await clickSentence(p, 6); await wait(p, 400);
    r.narrow = await p.evaluate(() => {
      const pn = document.getElementById('flr-panel'), r = pn.getBoundingClientRect();
      const rows = new Set(Array.from(pn.querySelectorAll('.flr-row:first-of-type button')).filter(b => b.offsetParent).map(b => Math.round(b.getBoundingClientRect().top)));
      return { panelH: Math.round(r.height), share: Math.round(100 * r.height / innerHeight) + '%', buttonRows: rows.size, w: Math.round(r.width), vw: innerWidth };
    });
    r.narrow.hl = await p.evaluate(HL);
    await shot(p, 'narrow-1024');
    await stopIfSpeaking(p);
    await p.setViewportSize(vp); await wait(p, 300);

    // 6. persistence: position 4, «Без тексту», 1.1×, 🐢 -> reload -> open again
    await clickSentence(p, 3); await stopIfSpeaking(p);
    await p.selectOption('#flr-panel [data-a=mode]', 'no-text');
    await p.evaluate(() => { const e = document.querySelector('#flr-panel [data-a=rate]'); e.value = '1.1'; e.dispatchEvent(new Event('input', { bubbles: true })); });
    await p.keyboard.press('s'); await stopIfSpeaking(p);
    await p.reload({ waitUntil: 'domcontentloaded' }); await wait(p, 4000);
    await inject(p, src);
    r.persisted = await panelState(p);
    // back to the defaults for the next site
    await p.selectOption('#flr-panel [data-a=mode]', 'reading');
    await p.evaluate(() => { const e = document.querySelector('#flr-panel [data-a=rate]'); e.value = '0.9'; e.dispatchEvent(new Event('input', { bubbles: true })); });
    await p.keyboard.press('s');
    await p.evaluate(() => { try { localStorage.removeItem('flr-pos:' + location.pathname); } catch (e) {} });
    r.errs = await p.evaluate(() => window.__errs);
    await p.close();
  },

  // the popup at the left, top and right edges and just above the panel, in a 1366 and a 1024 px wide window
  async edges(ctx, src) {
    const p = await open(ctx, url, src);
    const r = out.edges = {};
    const vp = await p.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    for (const [label, size] of [['wide', vp], ['1024', { width: 1024, height: 700 }]]) {
      await p.setViewportSize(size); await wait(p, 500);
      const panelTop = await p.evaluate(() => document.getElementById('flr-panel').getBoundingClientRect().top);
      r[label] = {
        left: await popupAt(p, await wordAt(p, 'left', 200)),
        top: await popupAt(p, await wordAt(p, 'any', 4)),
        right: await popupAt(p, await wordAt(p, 'right', 250)),
        abovePanel: await popupAt(p, await wordAt(p, 'any', panelTop - 30)),
      };
      await shot(p, 'popup-above-panel-' + label);
      await p.mouse.click(3, 300);
    }
    await p.setViewportSize(vp);
    await p.close();
  },

  async spa(ctx, src) {
    const p = await open(ctx, url, src);
    const r = out.spa = {};
    await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); await wait(p, 300); await stopIfSpeaking(p);
    r.before = await panelState(p);
    const link = p.locator('a', { hasText: arg }).first();
    await link.click(); await wait(p, 3000);
    r.navigated = { url: p.url(), reloaded: await p.evaluate(() => !window.__probe) };
    r.panelAfterNav = await panelState(p);
    await clearUtt(p);
    await p.keyboard.press(' '); await wait(p, 800);
    r.spaceSpeaks = (await utt(p)).map(u => u.text.slice(0, 80));
    r.spokenTextOnPage = await p.evaluate(t => document.body.innerText.includes(t), (r.spaceSpeaks[0] || '').slice(0, 40));
    await stopIfSpeaking(p);
    await p.keyboard.press('ArrowRight'); await wait(p, 300); await stopIfSpeaking(p);
    r.savedPos = await p.evaluate(() => localStorage.getItem('flr-pos:' + location.pathname));
    await inject(p, src); // the bookmark clicked again
    r.reopened = await panelState(p);
    await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('flr-pos:')).forEach(k => localStorage.removeItem(k)));
    await p.close();
  },

  async infinite(ctx, src) {
    const p = await open(ctx, url, src);
    const r = out.infinite = { start: await panelState(p) };
    r.startH = await p.evaluate(() => document.documentElement.scrollHeight);
    for (let k = 0; k < 4; k++) { await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await wait(p, 2500); }
    r.endH = await p.evaluate(() => document.documentElement.scrollHeight);
    r.afterScroll = await p.evaluate(() => {
      const blocks = Array.from(document.querySelectorAll('p,h2,h3,li')).filter(b => b.getClientRects().length && b.innerText.trim().length > 30);
      return { blocks: blocks.length, unwrapped: blocks.filter(b => !b.querySelector('.flr-s')).length };
    });
    await inject(p, src); // the bookmark clicked again
    r.reopened = await panelState(p);
    await clickSentence(p, r.reopened.n - 1);
    r.lastSentenceHl = await p.evaluate(HL);
    await stopIfSpeaking(p);
    await shot(p, 'end');
    await p.close();
  },

  async iframe(ctx, src) {
    const p = await open(ctx, url, src);
    const r = out.iframe = { top: await panelState(p) };
    r.topSentences = await p.evaluate(() => window.__flr._state.sentences.slice(0, 6).map(s => s.text.slice(0, 80)));
    r.frames = await Promise.all(p.frames().filter(f => f !== p.mainFrame()).map(async f => ({ url: f.url().slice(0, 100),
      chars: await f.evaluate(() => document.body ? document.body.innerText.length : 0).catch(e => 'ERR ' + e.message.slice(0, 60)) })));
    // a click on text inside the frame: does anything happen? (the app only sees the top document)
    const fr = p.frames().find(f => f !== p.mainFrame() && r.frames.find(x => x.url === f.url().slice(0, 100) && x.chars > 100));
    if (fr) {
      await clearUtt(p);
      const el = fr.locator('p').filter({ hasText: /\w{4,}.*\w{4,}/ }).first();
      await el.click().catch(e => { r.frameClickErr = e.message.slice(0, 80); });
      await wait(p, 800);
      r.frameClick = { utt: (await utt(p)).length, state: await panelState(p) };
      await el.dblclick().catch(() => {});
      await wait(p, 1500);
      r.frameDblclickPopup = await p.evaluate(() => { const e = document.getElementById('flr-pop'); return !!e && e.style.display !== 'none'; });
      await p.keyboard.press(' '); await wait(p, 600);
      r.spaceWithFrameFocus = { utt: (await utt(p)).length, active: await p.evaluate(() => document.activeElement.tagName) };
      // the frame's own document with the script injected into it (what a same-origin frame or Tampermonkey's
      // @match on the frame URL would give)
      await fr.evaluate(PROBE).catch(() => {});
      r.injectedIntoFrame = await fr.evaluate(src).then(() => fr.evaluate(() => window.__flr && window.__flr._state.sentences.length)).catch(e => 'ERR ' + e.message.slice(0, 80));
    }
    await shot(p, 'iframe');
    await p.close();
  },

  async sticky(ctx, src) {
    const p = await open(ctx, url, src);
    const r = out.sticky = {};
    r.bars = (await p.evaluate(OVERLAYS)).bars;
    // play sentence k, then scroll so k+1 sits just under the top edge (inside the header area) and press →
    const k = 10;
    await clickSentence(p, k); await stopIfSpeaking(p);
    await p.evaluate(k => window.scrollBy(0, window.__flr._state.sentences[k + 1].els[0].getBoundingClientRect().top - 70), k);
    await wait(p, 800);
    r.bars2 = (await p.evaluate(OVERLAYS)).bars;
    r.beforeKey = await p.evaluate(HL);
    await p.keyboard.press('ArrowRight'); await wait(p, 1200);
    r.afterNext = await p.evaluate(HL);
    await shot(p, 'sticky-next');
    await stopIfSpeaking(p);
    // ← from further down: the previous sentence comes back from above the viewport
    await p.evaluate(k => window.scrollBy(0, window.__flr._state.sentences[k + 1].els[0].getBoundingClientRect().top + 300), k);
    await wait(p, 500);
    await p.keyboard.press('ArrowLeft'); await wait(p, 1200);
    r.afterPrev = await p.evaluate(HL);
    await shot(p, 'sticky-prev');
    await stopIfSpeaking(p);
    await p.close();
  },

  async long(ctx, src) {
    const p = await open(ctx, url, src);
    const r = out.long = { injectMs: out.injectMs, state: await panelState(p) };
    r.keyMs = await p.evaluate(async () => {
      const t = [];
      for (let k = 0; k < 6; k++) { const a = performance.now(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); t.push(Math.round(performance.now() - a)); }
      window.speechSynthesis.cancel();
      return t;
    });
    await stopIfSpeaking(p);
    r.updateMs = await p.evaluate(() => { const a = performance.now(); document.querySelector('#flr-panel [data-a=mode]').value = 'no-text'; document.querySelector('#flr-panel [data-a=mode]').dispatchEvent(new Event('change')); const t = performance.now() - a; document.querySelector('#flr-panel [data-a=mode]').value = 'reading'; document.querySelector('#flr-panel [data-a=mode]').dispatchEvent(new Event('change')); return Math.round(t); });
    await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('flr-pos:')).forEach(k => localStorage.removeItem(k)));
    await p.close();
  },

  async rates(ctx) {
    const p = await ctx.newPage();
    await p.goto(url, { waitUntil: 'domcontentloaded' }); await wait(p, 2000);
    out.rates = await p.evaluate(async () => {
      const synth = speechSynthesis;
      let vs = synth.getVoices();
      for (let k = 0; k < 20 && !vs.length; k++) { await new Promise(r => setTimeout(r, 200)); vs = synth.getVoices(); }
      const text = 'Alan rang the bell outside the tall office building, and waited for someone to open the door.';
      const res = {};
      for (const name of ['Zoe (Premium)', 'Samantha', 'Daniel', 'Google US English']) {
        const v = vs.find(x => x.name === name); if (!v) { res[name] = 'not installed'; continue; }
        res[name] = {};
        for (const rate of [0.5, 0.7, 0.9, 1.0]) {
          res[name][rate] = await new Promise(done => {
            const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang; u.rate = rate;
            let s = 0; u.onstart = () => { s = performance.now(); }; u.onend = () => done(Math.round(performance.now() - s)); u.onerror = e => done('err ' + e.error);
            synth.cancel(); setTimeout(() => synth.speak(u), 80);
            setTimeout(() => done('timeout'), 20000);
          });
        }
        res[name]['0.7 vs 0.9'] = '+' + Math.round(100 * (res[name][0.7] / res[name][0.9] - 1)) + '%';
      }
      return res;
    });
    await p.close();
  },
};

(async () => {
  const { src, version } = await liveScript();
  out.version = version;
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
  const ctx = browser.contexts()[0];
  try { await scenarios[scenario](ctx, src); } catch (e) { out.error = e.message.split('\n')[0]; }
  fs.writeFileSync(path.join(OUT, `deep-${name}-${scenario}.json`), JSON.stringify(out, null, 1));
  console.log(JSON.stringify(out, null, 1));
  process.exit(0);
})();
