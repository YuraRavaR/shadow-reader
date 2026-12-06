// Quick check over many sites: one page load each, the live script from Pages injected directly (as Tampermonkey
// runs it, so the page's CSP can't block it). Writes exploratory/.out/<id>.json plus screenshots.
//   node exploratory/tools/batch.cjs exploratory/tools/sites-2026-11-30.json [id ...]
// The sites file is [{ id, kind, url }]. Needs the Chrome from chrome.sh running.
// What one run does on a site, in order:
//   1. load; read the CSP header (+ <meta>) -> would the bookmarklet load (github.io, jsDelivr)? would translation be
//      allowed (connect-src)? Trusted Types?
//   2. measure the page (document height, the biggest article/main) before wrapping
//   3. a CSP probe: a <script> to a missing file on github.io and on jsDelivr; a `securitypolicyviolation` = blocked
//   4. inject the app; press Space *before* touching any consent dialog (does the dialog hold the keyboard?)
//   5. dismiss a cookie dialog if one is there (throwaway profile), then: Space, ->, click a sentence, -> after
//      scrolling to the top, a double-click translation, «Без тексту»; the highlight's visibility at each step
//   6. text found vs missed/extra, splitting suspects, layout after, panel CSS, errors
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { PROBE } = require('./sr.cjs');

const OUT = path.join(__dirname, '..', '.out');
fs.mkdirSync(OUT, { recursive: true });
const PAGES_SCRIPT = 'https://yuraravar.github.io/shadow-reader/shadow-reader.js';

// Accept buttons of cookie/consent dialogs (en, de, fr, es, uk). Only consent: never "continue", "subscribe", "sign in".
const CONSENT = /^\s*(consent|yes,? i['’]?m happy|accept all( cookies)?|accept( cookies)?|i accept|agree|i agree|agree (and|&) (close|continue)|accept (and|&) continue|allow all( cookies)?|got it|alle akzeptieren|akzeptieren( und weiter)?|zustimmen|einverstanden|alle zulassen|tout accepter|accepter( et (fermer|continuer))?|j['’]accepte|aceptar( todo| y (continuar|cerrar))?|consentir|прийняти( все)?|погоджуюсь|приймаю|зрозуміло)\s*$/i;

const CONSENT_FIRST = !!process.env.CONSENT_FIRST; // dismiss the cookie dialog before injecting (as a user would)
// Clicks the accept button of a cookie/consent dialog in any frame (open shadow roots included); retries while the
// dialog loads. Returns what was clicked, or the visible button texts when nothing matched (for the report).
async function dismissConsent(p, tries = 4) {
  for (let k = 0; k < tries; k++) {
    for (const f of p.frames()) {
      for (const loc of [f.getByRole('button', { name: CONSENT }), f.locator('button,a,[role=button],input[type=button],input[type=submit]').filter({ hasText: CONSENT })]) {
        try {
          const b = loc.first();
          if (!(await b.isVisible())) continue;
          const name = ((await b.innerText().catch(() => '')) || (await b.getAttribute('title')) || '').trim();
          await b.click({ timeout: 2500 });
          await p.waitForTimeout(1500);
          return { clicked: name, frame: f === p.mainFrame() ? 'main' : f.url().slice(0, 80), navigated: false };
        } catch (e) { /* not clickable: try the next one */ }
      }
    }
    if (k < tries - 1) await p.waitForTimeout(1500);
  }
  const seen = [];
  for (const f of p.frames()) {
    const t = await f.locator('button,[role=button]').evaluateAll(bs => bs.filter(b => b.getClientRects().length).map(b => (b.innerText || b.title || '').trim().slice(0, 30)).filter(Boolean).slice(0, 12)).catch(() => []);
    if (t.length && (f !== p.mainFrame() || /cookie|consent|privacy|datenschutz|cookies/i.test(await f.evaluate(() => document.body.innerText.slice(0, 20000)).catch(() => '')))) seen.push({ frame: f === p.mainFrame() ? 'main' : f.url().slice(0, 60), buttons: t });
  }
  return seen.length ? { clicked: null, seen: seen.slice(0, 4) } : null;
}

// --- CSP ------------------------------------------------------------------------------------------------------------
function parseCsp(headers) {
  const all = headers.filter(Boolean).join(',').split(',').map(p => p.trim()).filter(Boolean);
  return all.map(policy => {
    const d = {};
    policy.split(';').map(x => x.trim()).filter(Boolean).forEach(x => {
      const [name, ...vals] = x.split(/\s+/);
      if (!(name.toLowerCase() in d)) d[name.toLowerCase()] = vals;
    });
    return d;
  });
}
function hostAllowed(list, url) {
  const u = new URL(url);
  if (list.includes("'none'") && list.length === 1) return false;
  if (list.includes("'strict-dynamic'")) return false; // host lists are ignored then
  return list.some(src => {
    if (src === '*' || src === 'https:') return true;
    const m = src.match(/^(https?:\/\/)?(\*\.)?([^/:]+)(:\d+|:\*)?(\/.*)?$/);
    if (!m || src.startsWith("'")) return false;
    const host = m[3].toLowerCase();
    if (m[2]) return u.hostname.endsWith('.' + host);
    if (u.hostname !== host) return false;
    if (m[5] && m[5] !== '/') return m[5].endsWith('/') ? u.pathname.startsWith(m[5]) : u.pathname === m[5];
    return true;
  });
}
function cspVerdict(policies, url, directives) {
  // every enforced policy must allow it
  for (const p of policies) {
    const dir = directives.find(x => p[x]);
    if (dir && !hostAllowed(p[dir], url)) return { allowed: false, by: dir, list: p[dir].join(' ').slice(0, 300) };
  }
  return { allowed: true };
}

// --- in-page helpers (run in the page) -------------------------------------------------------------------------------
const MEASURE = () => {
  const cands = Array.from(document.querySelectorAll('article,main,[role=main]'))
    .filter(e => e.getClientRects().length).map(e => ({ e, n: e.innerText.replace(/\s+/g, ' ').trim().length }));
  cands.sort((a, b) => b.n - a.n);
  const m = cands[0];
  document.querySelectorAll('[data-flr-probe-main]').forEach(e => e.removeAttribute('data-flr-probe-main'));
  if (m) m.e.setAttribute('data-flr-probe-main', '1');
  return {
    docH: document.documentElement.scrollHeight,
    main: m ? { tag: m.e.tagName.toLowerCase() + (m.e.id ? '#' + m.e.id : '') + (m.e.className && typeof m.e.className === 'string' ? '.' + m.e.className.trim().split(/\s+/).slice(0, 2).join('.') : ''),
      chars: m.n, h: Math.round(m.e.getBoundingClientRect().height) } : null,
    bodyChars: document.body.innerText.replace(/\s+/g, ' ').trim().length,
    lang: document.documentElement.lang,
  };
};
const CSP_PROBE = async () => {
  const test = src => new Promise(res => {
    let v = null;
    const on = e => { // report-only policies fire this event too: only an enforced one blocks
      if (e.disposition === 'enforce' && e.blockedURI && new URL(e.blockedURI, location.href).host === new URL(src).host) v = e.effectiveDirective;
    };
    document.addEventListener('securitypolicyviolation', on);
    let s;
    try {
      s = document.createElement('script');
      s.src = src;
    } catch (e) { document.removeEventListener('securitypolicyviolation', on); return res('trusted-types: ' + e.message.slice(0, 80)); }
    s.onerror = s.onload = () => setTimeout(() => { document.removeEventListener('securitypolicyviolation', on); s.remove(); res(v ? 'blocked: ' + v : 'allowed'); }, 600);
    (document.head || document.documentElement).appendChild(s);
    setTimeout(() => res(v ? 'blocked: ' + v : 'timeout'), 6000);
  });
  return {
    githubIo: await test('https://yuraravar.github.io/shadow-reader/__csp-probe-404.js'),
    jsdelivr: await test('https://cdn.jsdelivr.net/gh/YuraRavaR/shadow-reader@main/__csp-probe-404.js'),
  };
};
// fixed/sticky bars and what covers the panel
const OVERLAYS = () => {
  const vw = innerWidth, vh = innerHeight, out = { bars: [], panelCovered: [], active: null };
  const a = document.activeElement;
  out.active = a ? a.tagName.toLowerCase() + (a.id ? '#' + a.id.slice(0, 40) : '') + (a.tagName === 'IFRAME' ? ' ' + (a.src || '').slice(0, 80) : '') : null;
  for (const e of document.querySelectorAll('body *')) {
    if (e.closest('#flr-panel,#flr-pop')) continue;
    const cs = getComputedStyle(e);
    if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;
    if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue;
    const r = e.getBoundingClientRect();
    if (r.width < vw * 0.5 || r.height < 20 || r.bottom <= 0 || r.top >= vh) continue;
    const where = r.top <= 5 ? 'top' : r.bottom >= vh - 5 ? 'bottom' : 'middle';
    out.bars.push({ where, pos: cs.position, h: Math.round(r.height), top: Math.round(r.top), el: e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/)[0] : ''), text: (e.innerText || '').replace(/\s+/g, ' ').slice(0, 60) });
  }
  // keep the outermost bars only
  out.bars = out.bars.slice(0, 8);
  const p = document.getElementById('flr-panel');
  if (p && p.style.display !== 'none') {
    const r = p.getBoundingClientRect();
    out.panel = { top: Math.round(r.top), h: Math.round(r.height), w: Math.round(r.width) };
    for (const [fx, fy] of [[0.1, 0.2], [0.5, 0.2], [0.9, 0.2], [0.1, 0.8], [0.5, 0.8], [0.9, 0.8]]) {
      const el = document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy);
      if (el && !el.closest('#flr-panel')) out.panelCovered.push(el.tagName.toLowerCase() + (el.id ? '#' + el.id : ''));
    }
  }
  return out;
};
// is the current sentence on screen, above the panel, and not covered (sticky header, overlay)?
const HL = () => {
  const S = window.__flr._state, s = S.sentences[S.cur];
  const el = s && s.els[0];
  if (!el) return { cur: S.cur, noEl: true };
  const r = el.getClientRects()[0] || el.getBoundingClientRect();
  const p = document.getElementById('flr-panel').getBoundingClientRect();
  const x = Math.min(innerWidth - 2, Math.max(1, r.left + Math.min(r.width, 40) / 2)), y = r.top + r.height / 2;
  const at = (y > 0 && y < innerHeight) ? document.elementFromPoint(x, y) : null;
  const cs = getComputedStyle(el);
  return {
    cur: S.cur, top: Math.round(r.top), bottom: Math.round(r.bottom), panelTop: Math.round(p.top),
    inView: r.bottom > 0 && r.top < innerHeight, underPanel: r.bottom > p.top && r.top < p.bottom,
    coveredBy: at && !el.contains(at) && !at.contains(el) && !at.closest('.flr-s') ? at.tagName.toLowerCase() + (at.id ? '#' + at.id : '') + (typeof at.className === 'string' && at.className ? '.' + at.className.trim().split(/\s+/)[0] : '') : null,
    bg: cs.backgroundColor, shadow: cs.boxShadow !== 'none', cls: el.className,
  };
};
// what was wrapped, missed and extra
const TEXT = () => {
  const S = window.__flr._state, main = document.querySelector('[data-flr-probe-main]');
  const spans = Array.from(document.querySelectorAll('.flr-s'));
  const chars = spans.reduce((n, s) => n + s.textContent.length, 0);
  const inMain = main ? spans.filter(s => main.contains(s)).reduce((n, s) => n + s.textContent.length, 0) : null;
  const EXTRA = /comment|related|most-?(viewed|popular|read)|recommend|newsletter|promo|cookie|consent|share|social|(?<!no-)sidebar|byline|credit|advert|\bads?\b|subscribe|signup|teaser|more-?from|read-?more|trending|author|bio\b|tags?\b|breadcrumb|disclaimer|copyright|footnote|reference|citation|caption/i;
  const sentEl = s => s.els[0];
  const desc = e => { const out = []; for (let x = e; x && x !== document.body && out.length < 12; x = x.parentElement) out.push(x.tagName.toLowerCase() + (x.id ? '#' + x.id : '') + (typeof x.className === 'string' && x.className ? '.' + x.className.trim().split(/\s+/).join('.') : '')); return out; };
  const extra = {};
  const outside = [];
  S.sentences.forEach((s, i) => {
    const e = sentEl(s); if (!e) return;
    if (main && !main.contains(e)) outside.push(i + ': ' + s.text.slice(0, 90));
    const chain = desc(e).join(' < ');
    const m = chain.match(EXTRA);
    if (m) { const k = m[0].toLowerCase(); (extra[k] = extra[k] || []).push(i + ': ' + s.text.slice(0, 80) + '  ⟨' + desc(e).find(d => EXTRA.test(d)).slice(0, 70) + '⟩'); }
  });
  Object.keys(extra).forEach(k => { extra[k] = { n: extra[k].length, ex: extra[k].slice(0, 4) }; });
  // missed: visible paragraphs/headings/captions in the main area that hold no sentence
  const scope = main || document.body;
  const missed = Array.from(scope.querySelectorAll('p,h1,h2,h3,figcaption,li,blockquote')).filter(b => {
    if (!b.getClientRects().length || b.querySelector('.flr-s') || b.closest('.flr-s')) return false;
    if (b.closest('#flr-panel,#flr-pop')) return false;
    const t = b.innerText.replace(/\s+/g, ' ').trim();
    if (/^(P|LI|BLOCKQUOTE)$/.test(b.tagName)) return t.length >= 80 && !b.querySelector('p,li');
    return t.length >= 15;
  }).map(b => b.tagName.toLowerCase() + ': ' + b.innerText.replace(/\s+/g, ' ').trim().slice(0, 90));
  const h1 = document.querySelector('h1');
  return {
    n: S.sentences.length, spans: spans.length, chars, inMain,
    h1: h1 ? { text: h1.innerText.trim().slice(0, 90), wrapped: !!h1.querySelector('.flr-s'), visible: !!h1.getClientRects().length } : null,
    figcaptions: { all: scope.querySelectorAll('figcaption').length, wrapped: Array.from(scope.querySelectorAll('figcaption')).filter(f => f.querySelector('.flr-s')).length },
    outside: { n: outside.length, ex: outside.slice(0, 6), last: outside.slice(-3) },
    extra, missed: { n: missed.length, ex: missed.slice(0, 8) },
  };
};
// suspicious splitting
const SPLIT = () => {
  const t = window.__flr._state.sentences.map(s => s.text);
  const ABBR = /(?:^|[\s(])(Mr|Mrs|Ms|Dr|St|Prof|Rev|Sr|Jr|Gen|Gov|Sen|Rep|Lt|Col|Capt|Mt|No|Nos|Vol|vols?|pp?|ca?|cf|vs|etc|approx|Inc|Ltd|Co|Corp|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|e\.g|i\.e|U\.S|U\.K|U\.N|a\.m|p\.m|z\.B|bzw|Nr|Hr|Fr|Sra?|Sr|Dña?|Av|núm|Mme|Mlle|vgl|usw|d\.h|ім|св|р|ст|т\.д|т\.п|гр|ін|млн|млрд|тис|грн|див|англ|ff?|op|ed|eds|trans|fig|Fig|ch|sec|art|Abs|Art|S|Bd|Jh|Jhd|v\.\s?Chr|n\.\s?Chr|[A-Z])\.$/;
  const pick = (f, k = 8) => { const r = []; t.forEach((s, i) => { if (f(s, i)) r.push(i + ': ' + (s.length > 110 ? s.slice(0, 50) + ' … ' + s.slice(-50) : s)); }); return { n: r.length, ex: r.slice(0, k) }; };
  return {
    first: t.slice(0, 5), last: t.slice(-5),
    short: pick(s => s.length < 15, 12),
    lower: pick(s => /^\p{Ll}/u.test(s)),
    footnote: pick(s => /\[\d+\]|\[[a-z]\]|^\d+\]|\[$|\[\d+$|^\[?\d+\]?\.?$/.test(s)),
    abbr: pick(s => ABBR.test(s)),
    ordinal: pick((s, i) => /(^|\s)\d{1,2}\.$/.test(s) && i + 1 < t.length && /^\p{L}/u.test(t[i + 1])),
    glued: pick(s => /\p{Ll}{3}\p{Lu}\p{Ll}{2}/u.test(s.replace(/\b(JavaScript|TypeScript|YouTube|iPhone|iPad|GitHub|PlayStation|LinkedIn|WordPress|PayPal|McDonald|MacBook|DevTools|WebView|PowerShell|OpenAI|ChatGPT|DeepMind|TikTok|WhatsApp|SpaceX|FedEx|BlackRock|PlayWright|NodeJS|NextJS|DevOps|FastAPI|PyPI|McCain|McConnell|DeSantis|MacArthur|LaGuardia|DiCaprio|O'\p{L}+)\b/gu, ''))),
    long: pick(s => s.length > 400, 4),
    noTerminal: pick((s, i) => s.length > 60 && !/[.!?…:;"'”’»)\]]$/.test(s), 4),
  };
};
const ST = () => { const S = window.__flr && window.__flr._state; return S ? { n: S.sentences.length, cur: S.cur, speaking: S.speaking, mode: S.mode } : null; };

async function checkSite(ctx, site, src, version) {
  const r = { id: site.id, kind: site.kind, url: site.url, version, when: new Date().toISOString(), steps: [] };
  const errors = [];
  const p = await ctx.newPage();
  let injected = false;
  p.on('pageerror', e => errors.push({ after: injected, type: 'pageerror', text: String(e.message).slice(0, 200), stack: String(e.stack || '').split('\n').slice(0, 3).join(' | ').slice(0, 300) }));
  p.on('console', m => { if (m.type() === 'error') errors.push({ after: injected, type: 'console', text: m.text().slice(0, 200), at: (m.location() || {}).url }); });
  const failed = [];
  p.on('requestfailed', q => { if (/translate|mymemory|github\.io|jsdelivr/.test(q.url())) failed.push(q.url().slice(0, 100) + ' ' + (q.failure() || {}).errorText); });
  try {
    const resp = await p.goto(site.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    r.status = resp && resp.status();
    r.finalUrl = p.url();
    const h = resp ? await resp.headersArray() : [];
    const cspH = h.filter(x => x.name.toLowerCase() === 'content-security-policy').map(x => x.value);
    await p.waitForTimeout(4500);
    if (CONSENT_FIRST) {
      r.consent = await dismissConsent(p, 5);
      await p.waitForLoadState('domcontentloaded').catch(() => {});
      r.finalUrl = p.url();
    }
    r.title = await p.title();
    const meta = await p.$$eval('meta[http-equiv]', ms => ms.filter(m => /content-security-policy/i.test(m.httpEquiv)).map(m => m.content)).catch(() => []);
    const policies = parseCsp(cspH.concat(meta));
    r.csp = {
      header: cspH.length ? cspH.join(' ,, ').slice(0, 1500) : null, meta: meta.length ? meta.join(' ,, ').slice(0, 600) : null,
      bookmarklet: cspVerdict(policies, PAGES_SCRIPT, ['script-src-elem', 'script-src', 'default-src']),
      jsdelivr: cspVerdict(policies, 'https://cdn.jsdelivr.net/gh/YuraRavaR/shadow-reader@main/docs/shadow-reader.js', ['script-src-elem', 'script-src', 'default-src']),
      translate: cspVerdict(policies, 'https://translate.googleapis.com/translate_a/single', ['connect-src', 'default-src']),
      mymemory: cspVerdict(policies, 'https://api.mymemory.translated.net/get', ['connect-src', 'default-src']),
      trustedTypes: policies.some(x => x['require-trusted-types-for']),
    };
    r.before = await p.evaluate(MEASURE);
    r.cspProbe = await p.evaluate(CSP_PROBE).catch(e => ({ error: e.message.slice(0, 120) }));

    // inject the live script, as Tampermonkey would
    await p.evaluate(PROBE);
    injected = true;
    try { await p.evaluate(src); } catch (e) { r.injectError = e.message.slice(0, 300); }
    await p.waitForTimeout(1500);
    await p.waitForFunction(() => { const v = document.querySelector('#flr-panel [data-a=voice]'); return v && v.options.length; }, null, { timeout: 4000 }).catch(() => {});
    r.app = await p.evaluate(() => {
      const f = window.__flr, p = document.getElementById('flr-panel');
      if (!f) return { loaded: false };
      const v = p && p.querySelector('[data-a=voice]');
      const lab = p && p.querySelector('label'), btn = p && p.querySelector('button[data-a=play]'), txt = p && p.querySelector('.flr-text');
      const cs = e => e ? getComputedStyle(e) : {};
      return {
        loaded: true, version: f.version, count: p && p.querySelector('.flr-count').textContent,
        voice: v && v.selectedOptions[0] && v.selectedOptions[0].textContent, voices: v && v.options.length,
        panelCss: { labelWeight: cs(lab).fontWeight, labelSize: cs(lab).fontSize, labelColor: cs(lab).color, btnFont: (cs(btn).fontFamily || '').slice(0, 40),
          btnSize: cs(btn).fontSize, btnPad: cs(btn).padding, btnH: btn && Math.round(btn.getBoundingClientRect().height), textSize: cs(txt).fontSize, textLH: cs(txt).lineHeight,
          panelH: p && Math.round(p.getBoundingClientRect().height) },
      };
    });
    r.overlaysBefore = await p.evaluate(OVERLAYS);
    // layout right after wrapping (compare with r.before)
    r.after = await p.evaluate(() => ({ docH: document.documentElement.scrollHeight, mainH: (e => e && Math.round(e.getBoundingClientRect().height))(document.querySelector('[data-flr-probe-main]')) }));
    if (!r.app.loaded) return r;
    r.text = await p.evaluate(TEXT);
    r.split = await p.evaluate(SPLIT);

    // Space before anything touched the consent dialog
    await p.evaluate(() => { window.__utt.length = 0; });
    await p.keyboard.press(' ');
    await p.waitForTimeout(900);
    r.spaceBeforeConsent = { utt: (await p.evaluate(() => window.__utt.length)), active: r.overlaysBefore.active };
    if ((await p.evaluate(ST)).speaking) await p.keyboard.press(' ');

    // cookie/consent dialog: dismiss it (throwaway profile)
    if (!CONSENT_FIRST) r.consent = await dismissConsent(p, 1);
    r.overlaysAfter = await p.evaluate(OVERLAYS);

    // playback: Space plays sentence 1 with the voice for the page's language
    await p.evaluate(() => { window.__utt.length = 0; window.scrollTo(0, 0); if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); });
    const n = (await p.evaluate(ST)).n;
    if (n) {
      const s0 = (await p.evaluate(ST)).cur;
      await p.keyboard.press(' ');
      await p.waitForTimeout(1800);
      r.space = { from: s0, st: await p.evaluate(ST), utt: (await p.evaluate(() => window.__utt.slice(0, 2))), hl: await p.evaluate(HL) };
      await p.keyboard.press('ArrowRight');
      await p.waitForTimeout(1500);
      r.arrow = { st: await p.evaluate(ST), utt: (await p.evaluate(() => window.__utt.slice(-1)[0])), hl: await p.evaluate(HL), url: p.url() === r.finalUrl };
      if ((await p.evaluate(ST)).speaking) await p.keyboard.press(' ');

      // click a sentence a bit further down (not inside a link)
      const target = await p.evaluate(() => {
        const S = window.__flr._state;
        for (let i = Math.min(8, S.sentences.length - 1); i < S.sentences.length; i++) {
          const e = S.sentences[i].els.find(x => !x.closest('a,button,label,summary') && x.textContent.trim().length > 12);
          if (!e) continue;
          e.scrollIntoView({ block: 'center' });
          const rc = Array.from(e.getClientRects()).find(q => q.width > 20);
          if (!rc) continue;
          const x = rc.left + Math.min(rc.width / 2, 30), y = rc.top + rc.height / 2;
          const at = document.elementFromPoint(x, y);
          if (!at || !(at === e || e.contains(at))) continue;
          return { i, x, y };
        }
        return null;
      });
      if (target) {
        await p.evaluate(() => { window.__utt.length = 0; });
        await p.mouse.click(target.x, target.y);
        await p.waitForTimeout(1300);
        r.click = { target: target.i, st: await p.evaluate(ST), utt: (await p.evaluate(() => window.__utt.slice(-1)[0])), hl: await p.evaluate(HL), url: p.url() === r.finalUrl };
        await shot(p, site.id);
        if ((await p.evaluate(ST)).speaking) await p.keyboard.press(' ');
        // from the top of the page, → must bring the next sentence into view (above the panel, under no header)
        await p.evaluate(() => window.scrollTo(0, 0));
        await p.waitForTimeout(400);
        await p.keyboard.press('ArrowRight');
        await p.waitForTimeout(1600);
        r.scrollTo = { st: await p.evaluate(ST), hl: await p.evaluate(HL) };
        if ((await p.evaluate(ST)).speaking) await p.keyboard.press(' ');
      } else {
        await shot(p, site.id);
      }

      // translation: double-click a word of 5+ letters outside links
      const w = await p.evaluate(() => {
        const S = window.__flr._state;
        for (let i = 1; i < S.sentences.length; i++) for (const e of S.sentences[i].els) {
          if (e.closest('a,button,label,code')) continue;
          const tn = e.firstChild; if (!tn || tn.nodeType !== 3) continue;
          const m = /[\p{L}]{5,}/u.exec(tn.data); if (!m) continue;
          e.scrollIntoView({ block: 'center' });
          const rg = document.createRange(); rg.setStart(tn, m.index); rg.setEnd(tn, m.index + m[0].length);
          const rc = rg.getBoundingClientRect();
          if (!rc.width) continue;
          const at = document.elementFromPoint(rc.left + rc.width / 2, rc.top + rc.height / 2);
          if (!at || !(at === e || e.contains(at))) continue;
          return { word: m[0], x: rc.left + rc.width / 2, y: rc.top + rc.height / 2, i };
        }
        return null;
      });
      if (w) {
        await p.mouse.dblclick(w.x, w.y);
        const t0 = Date.now();
        await p.waitForFunction(() => { const b = document.querySelector('#flr-pop .flr-pop-b'); return b && !/перекладаю/.test(b.textContent); }, null, { timeout: 8000 }).catch(() => {});
        r.translate = await p.evaluate(() => {
          const pop = document.getElementById('flr-pop');
          if (!pop || pop.style.display === 'none') return { shown: false };
          const rc = pop.getBoundingClientRect();
          return { shown: true, head: pop.querySelector('b').textContent, body: pop.querySelector('.flr-pop-b').textContent.slice(0, 120),
            inViewport: rc.left >= 0 && rc.top >= 0 && rc.right <= innerWidth && rc.bottom <= innerHeight };
        });
        r.translate.word = w.word; r.translate.ms = Date.now() - t0;
        await p.mouse.click(5, 5).catch(() => {});
      }
      if ((await p.evaluate(ST)).speaking) await p.keyboard.press(' ');

      // «Без тексту»
      await p.selectOption('#flr-panel [data-a=mode]', 'no-text');
      await p.waitForTimeout(400);
      r.noText = await p.evaluate(() => {
        const S = window.__flr._state, all = document.querySelectorAll('.flr-s'), bl = document.querySelectorAll('.flr-s.flr-blur');
        const cur = S.sentences[S.cur].els[0], cs = cur && getComputedStyle(cur);
        return { spans: all.length, blurred: bl.length, curOutlined: !!cur && cur.classList.contains('flr-cur') && cs.boxShadow !== 'none', curBg: cs && cs.backgroundColor,
          curColor: cs && cs.color, otherColor: (e => e && getComputedStyle(e).color)(Array.from(bl).find(e => !e.classList.contains('flr-cur'))) };
      });
      await p.evaluate(() => { const S = window.__flr._state, e = S.sentences[S.cur].els[0]; e && e.scrollIntoView({ block: 'center' }); });
      await shot(p, site.id + '-notext');
      await p.selectOption('#flr-panel [data-a=mode]', 'reading');
      await p.waitForTimeout(300);
    }
    r.utterErrors = await p.evaluate(() => window.__utt.filter(u => u.err).map(u => u.err));
    r.appErrs = await p.evaluate(() => window.__errs);
  } catch (e) {
    r.error = e.message.split('\n')[0];
    await shot(p, site.id).catch(() => {});
  } finally {
    r.errors = errors.filter(e => e.after).slice(0, 15);
    r.errorsBefore = errors.filter(e => !e.after).length;
    r.requestFailed = failed;
    fs.writeFileSync(path.join(OUT, site.id + (CONSENT_FIRST ? '.consent-first' : '') + '.json'), JSON.stringify(r, null, 1));
    await p.evaluate(() => window.speechSynthesis && window.speechSynthesis.cancel()).catch(() => {});
    await p.close().catch(() => {});
  }
  return r;
}
const shot = (p, name) => p.screenshot({ path: path.join(OUT, name + (CONSENT_FIRST ? '.consent-first' : '') + '.png') });

module.exports = { PAGES_SCRIPT, CONSENT, OVERLAYS, HL, ST, TEXT, SPLIT, MEASURE, liveScript };
async function liveScript() {
  const src = await (await fetch(PAGES_SCRIPT + '?t=' + Date.now())).text();
  return { src, version: (src.match(/VERSION = '([^']+)'/) || [])[1] };
}
if (require.main === module) (async () => {
  const [sitesFile, ...only] = process.argv.slice(2);
  const sites = JSON.parse(fs.readFileSync(sitesFile, 'utf8')).filter(s => !only.length || only.includes(s.id));
  const src = await (await fetch(PAGES_SCRIPT + '?t=' + Date.now())).text();
  const version = (src.match(/VERSION = '([^']+)'/) || [])[1];
  console.log('live script', version, src.length, 'bytes;', sites.length, 'sites');
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
  const ctx = browser.contexts()[0];
  for (const site of sites) {
    const t = Date.now();
    const r = await checkSite(ctx, site, src, version);
    console.log([site.id, r.status, r.app ? (r.app.loaded ? r.text && r.text.n : 'NOT LOADED') : '-', r.csp ? (r.csp.bookmarklet.allowed ? 'bm✓' : 'bm✗') : '', r.error || '', ((Date.now() - t) / 1000).toFixed(0) + 's'].join('\t'));
  }
  process.exit(0);
})();
