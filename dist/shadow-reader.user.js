// ==UserScript==
// @name         Shadow Reader
// @namespace    https://github.com/YuraRavaR/shadow-reader
// @version      1.13.0
// @description  Listen to any web page sentence by sentence, repeat after the voice, record yourself, translate words to Ukrainian and collect them for Anki
// @author       Yurii Kochubailo
// @homepageURL  https://github.com/YuraRavaR/shadow-reader
// @updateURL    https://raw.githubusercontent.com/YuraRavaR/shadow-reader/main/dist/shadow-reader.user.js
// @downloadURL  https://raw.githubusercontent.com/YuraRavaR/shadow-reader/main/dist/shadow-reader.user.js
// @match        *://*/*
// @noframes
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      translate.googleapis.com
// @connect      api.mymemory.translated.net
// @run-at       document-idle
// ==/UserScript==
/*
 * Shadow Reader — listen to any text sentence by sentence, repeat it, record yourself,
 * translate words into Ukrainian (Ukrainian ones into English) and collect them for Anki.
 * Source of both the userscript and the script the bookmarklet loads (see scripts/build.mjs).
 * Note: the internal "flr" prefix (CSS ids, storage keys) is kept from the first version
 * so that saved settings and words survive updates.
 */
(function () {
  'use strict';
  const VERSION = '1.13.0';
  if (window.__flr) {
    if (window.__flr.version === VERSION) { window.__flr.open(); return; }
    // an older version is loaded on this page: shut it down and take over
    try { window.__flr.close(); } catch (e) {}
    ['flr-panel', 'flr-launch', 'flr-mini', 'flr-style', 'flr-pop'].forEach(id => document.querySelectorAll('#' + id).forEach(el => el.remove()));
  }

  // ---------- storage helpers ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem('flr-' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('flr-' + k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem('flr-' + k); } catch (e) {} }
  };

  const synth = window.speechSynthesis;
  const IS_FABULANG = /(^|\.)fabulang\.com$/.test(location.hostname);
  // the page's language as it marks it: `lang`, or on Fabulang the one in the address; read when needed, as a
  // single-page app may set it after loading
  function pageTag() {
    const seg2 = location.pathname.split('/').filter(Boolean)[1] || '';
    return IS_FABULANG && /^[a-z]{2}$/.test(seg2) ? seg2 : document.documentElement.lang || 'en';
  }
  const pageLang = () => pageTag().slice(0, 2).toLowerCase();
  // the script a language is written in: 'Latn', 'Cyrl', 'Jpan', …; an unknown language counts as Latin
  function scriptOf(tag) {
    for (const t of [tag.replace(/_/g, '-'), tag.slice(0, 2)]) {
      try { const s = new Intl.Locale(t).maximize().script; if (s) return s; } catch (e) {} // e.g. lang="en_US", "x"
    }
    return 'Latn';
  }
  // The language of a text: the page's, unless the text's alphabet contradicts it. Mostly Latin letters on a page in a
  // Cyrillic language are English, mostly Cyrillic ones on a page in a Latin-script language are Ukrainian. By the
  // alphabet only: German on an English page isn't recognised.
  function langOf(text) {
    const latin = (text.match(/\p{Script=Latin}/gu) || []).length, cyrillic = (text.match(/\p{Script=Cyrillic}/gu) || []).length;
    const script = scriptOf(pageTag());
    if (latin > cyrillic && script === 'Cyrl') return 'en';
    if (cyrillic > latin && script === 'Latn') return 'uk';
    return pageLang();
  }

  // practice modes (the `mode` setting); `hides` = the sentence is hidden in the panel, blurred on the page and
  // its translation held back until revealed with 👁 / V; `dictation` = type what you heard, then compare (V gives up).
  const MODES = {
    reading: { label: 'Читання', hides: false },
    'no-text': { label: 'Без тексту', hides: true },
    dictation: { label: 'Диктант', hides: true, dictation: true }
  };
  const savedMode = store.get('mode', 'reading');
  // A page's address: the key its position is saved under. A #fragment (a footnote link) or a query is the same page.
  const address = () => location.origin + location.pathname;
  const posKey = () => 'pos:' + location.pathname;

  const S = {
    sentences: [],      // the steps of the text: {text, els: [span, ...], whole}, whole sentences or their parts (see setSteps)
    cur: store.get(posKey(), 0),
    posKey: posKey(),   // where the position of the text being read is saved: under its page's address
    rate: store.get('rate', 0.9),
    auto: store.get('auto', false),
    recPause: store.get('recPause', false), // «Запис у паузі»: auto-pause records the learner and plays the recording (see recordPause)
    slowFirst: store.get('slowFirst', false), // «Спершу повільно»: each sentence at SLOW_RATE first, then at `rate`
    split: store.get('split', false), // «Ділити довгі речення»: a long sentence is several steps, one for each part
    mute: store.get('mute', false), // «Без голосу»: moving to a sentence doesn't speak it (ignored in «Диктант», see silent)
    pause: store.get('pause', 1.5),
    lang: pageLang(),   // the language of the text being read, decided once for the whole text (see detectLang)
    voiceURI: store.get('voice', ''), // the voice chosen for the site
    otherVoices: store.get('voices', {}), // {language: voice} chosen while reading text that isn't in the page's language
    mode: Object.prototype.hasOwnProperty.call(MODES, savedMode) ? savedMode : 'reading',
    speaking: false,
    waiting: false,
    utter: null,
    timer: null,
    url: null,
    recording: false, recUrl: null, // «Записати себе»: the microphone is on; the last recording (see toggleRec)
    mine: null,         // «Мій запис»: the Audio playing it, null when it isn't
    showTr: store.get('showTr', false), trFor: -1, // T; the whole sentence (its index) whose translation is shown or asked for
    trFailed: false,    // …and couldn't be fetched: tried again when the sentence is played or moved to (see select)
    layout: savedLayout(), // the panel's size and place chosen on this site, null = the default (see applyLayout)
    section: null,      // the one section open under the buttons: 'list' («Мої слова»), 'settings' («Налаштування») or null
    clip: false,        // the text isn't the page's own: from the clipboard («З буфера») or a selection; its position isn't saved
    picked: false,      // …it is a selection
    wide: false,        // found by the wider search (wideBlocks) and not started yet: ordinary paragraphs may still come
    seeking: false,     // the text read so far left the page; the new one is read once the page stops changing
    warning: '',        // why «Запис у паузі» turned itself off: unlike `note` it stays while auto-pause moves on (see stop, goTo)
    note: '',           // a one-off message under the sentence (e.g. the clipboard had no text)
    follow: false,      // scroll the page to the current sentence at the next update(), after a move without speech
    collapsed: false,   // the panel is folded into the chip (#flr-mini): only word translation works
    // per current sentence, reset on every sentence change (resetSentence):
    revealed: false,    // the sentence is shown in a mode that hides text
    result: null        // «Диктант»: the checked words (compareWords), null until checked
  };
  // the layout is per site even in the userscript: a panel fitted to Jira's page doesn't fit a blog's
  function savedLayout() {
    const L = store.get('layout', null);
    return L && ['x', 'bottom', 'w', 'h'].every(k => typeof L[k] === 'number' && isFinite(L[k])) ? L : null;
  }
  const hidesText = () => MODES[S.mode].hides;
  const textHidden = () => hidesText() && !S.revealed;
  const dictating = () => !!MODES[S.mode].dictation;
  const silent = () => S.mute && !dictating(); // «Диктант» can't work without sound: there every sentence is spoken
  // «Авто-пауза» is off in «Диктант» and with «Без голосу» (its pause is measured from the speech); the setting is kept
  const autoOff = () => dictating() || silent();

  // ---------- sentence splitting (returns offsets, so the page markup can be kept) ----------
  // A footnote marker right after a word or a sentence's end: Wikipedia's "sign.[1]", "capacity[2] is", "brain.[13][14]",
  // "[note 1]"; also in copied text. It belongs to the sentence it follows (and is highlighted with it), but isn't part
  // of the sentence's text: not spoken, translated or compared. Not a marker: "Press [1]" (after a space), "items[0]".
  const NOTE = '\\[(?:note )?[1-9]\\d{0,2}\\]';
  const NOTE_MARKER = new RegExp('(?<=\\S)' + NOTE, 'g'); // every marker in a text
  const NOTE_MARKERS_START = new RegExp('^(?:' + NOTE + ')+'); // the markers a text starts with
  // a sentence's text: its slice of the page or of a text without footnote markers, on one line
  const sentenceText = t => t.replace(NOTE_MARKER, '').replace(/\s+/g, ' ').trim();
  function sentenceRanges(raw) {
    const flat = raw.replace(/\s/g, ' '); // same length; newlines from HTML source must not split sentences
    // markers become spaces for the segmenter, which would cut "sign.[1] Human" after "sign.[" (offsets stay the same)
    const text = flat.replace(NOTE_MARKER, m => ' '.repeat(m.length));
    let segs = [];
    if (window.Intl && Intl.Segmenter) {
      for (const s of new Intl.Segmenter(pageLang(), { granularity: 'sentence' }).segment(text)) segs.push({ s: s.index, e: s.index + s.segment.length });
    } else {
      const re = /[^.!?…]+(?:[.!?…]+["'”’»)]*|$)\s*/g; let m;
      while ((m = re.exec(text)) && m[0]) segs.push({ s: m.index, e: m.index + m[0].length });
    }
    segs = segs.map(r => {
      let s = r.s, e = r.e;
      while (s < e && text[s] === ' ') s++;
      while (e > s && text[e - 1] === ' ') e--;
      return { s, e };
    }).filter(r => r.e > r.s && /[\p{L}\p{N}]/u.test(text.slice(r.s, r.e)));
    // Chrome's segmenter ends a sentence at every period, so pieces are joined back where the period doesn't end one
    const out = [];
    for (const r of segs) {
      const last = out[out.length - 1];
      if (last && continues(text.slice(last.s, last.e), text.slice(r.s, r.e), out.length === 1)) last.e = r.e;
      else out.push(r);
    }
    out.forEach(r => { const m = NOTE_MARKERS_START.exec(flat.slice(r.e)); if (m) r.e += m[0].length; }); // "sign.[1]"
    return out;
  }
  // English titles that a name follows: "Maryland Sen. Chris Van Hollen", "Roe vs. Wade"
  const TITLE = /(?:^|[^\p{L}])(?:Mr|Mrs|Ms|Mx|Dr|Prof|Sen|Rep|Gov|Gen|Col|Lt|Sgt|Capt|Cmdr|Adm|Maj|Rev|Hon|Pres|St|Mt|Jr|Sr|vs|v)\.$/u;
  // short forms that a number follows: "No. 5", "p. 12", "Fig. 3"; before a capital they end the sentence ("No. I stayed.")
  const NUMBERED = /(?:^|[^\p{L}])(?:No|Nos|p|pp|Fig|fig|Vol|vol)\.$/u;
  // an initial, in any script: "J. R. R. Tolkien", "(Т. Г. Шевченко)". Not "U.S." (a letter right after a period) and
  // not the pronoun in "So did I."
  const INITIAL = /(?:^|[\s(\[“"'‘«„])(?!I\.)\p{Lu}\.$/u;
  // whether piece carries on the sentence in prev rather than starting a new one; atStart: prev starts the text
  function continues(prev, piece, atStart) {
    if (/^\p{Ll}/u.test(piece) || piece.length < 3) return true; // '"Just be confident!" said Alan's mum.'
    if (TITLE.test(prev) || INITIAL.test(prev)) return true;
    if (NUMBERED.test(prev) && /^\d/.test(piece)) return true;
    if (atStart && /^\d{1,3}\.$/.test(prev)) return true; // the number of a heading or a list item: "1. Introduction"
    // a short dialogue tag after an exclaimed or asked quote: '"Alan!" Tanya shouted.' (and, at that cost, '"Stop!" He left.')
    return /(?:[!?…]|\.\.\.)["'”’»]$/.test(prev) && /\.$/.test(piece) && piece.split(/\s+/).length <= 4;
  }
  function splitSentences(text) {
    return sentenceRanges(text).map(r => sentenceText(text.slice(r.s, r.e)));
  }

  // ---------- parts of a long sentence («Ділити довгі речення») ----------
  const LONG = 120, MIN_WORDS = 4; // characters a sentence is spoken with; words (not lone dashes) in every part
  // where a sentence may be cut: after `,` `;` `:` a dash or " - ", with the quote mark that closes there ("late,” said")
  // and a footnote marker (blanked with \0), when a space follows; so not in "1,000" or "10:30"
  const CUT = /(?:[,;:–—]|(?<= )-(?= ))["'”’»“«]*\0* +(?=.)/g;
  // The offsets in `raw` (a slice of the page or of a text) where the parts of a long sentence start, the first one's 0
  // included. Not every comma is used: no part is longer than LONG if that can be helped, then there are as few parts as
  // possible, then their lengths are as even as possible. No cut leaves a part with fewer than MIN_WORDS words.
  function partStarts(raw) {
    if (sentenceText(raw).length <= LONG) return [0];
    const flat = raw.replace(/\s/g, ' ').replace(NOTE_MARKER, m => '\0'.repeat(m.length));
    const at = [0, ...Array.from(flat.matchAll(CUT), m => m.index + m[0].length), raw.length];
    // the length and the words of the text before each possible cut
    const len = [0], count = [0];
    for (let i = 1; i < at.length; i++) {
      const t = sentenceText(raw.slice(at[i - 1], at[i]));
      len.push(len[i - 1] + t.length + 1);
      count.push(count[i - 1] + t.split(' ').filter(w => /[\p{L}\p{N}]/u.test(w)).length);
    }
    // best[j]: the best way to cut the text before at[j]; cost: [characters over LONG, parts, sum of squared lengths]
    const best = [{ cost: [0, 0, 0] }];
    const cheaper = (a, b) => { const k = a.findIndex((v, i) => v !== b[i]); return k >= 0 && a[k] < b[k]; };
    for (let j = 1; j < at.length; j++) for (let i = 0; i < j; i++) {
      if (!best[i] || count[j] - count[i] < MIN_WORDS) continue;
      const l = len[j] - len[i] - 1, [over, n, sq] = best[i].cost;
      const cost = [over + Math.max(0, l - LONG), n + 1, sq + l * l];
      if (!best[j] || cheaper(cost, best[j].cost)) best[j] = { cost, from: i };
    }
    const starts = [];
    for (let j = at.length - 1; j > 0; j = best[j].from) {
      if (!best[j]) return [0]; // fewer than MIN_WORDS words in all
      starts.unshift(at[best[j].from]);
    }
    return starts;
  }
  // a sentence's text as the page has it, from its spans: a line break isn't in any of them (see wrapBlock)
  const rawText = els => els.map(e => ('br' in e.dataset ? LINE : '') + e.textContent).join('');
  // A span of a sentence that a cut goes through becomes .flr-whole and holds a .flr-s for each part's piece of it; the
  // other spans stay as they are. The spans of the whole sentence never change, so the page's layout and the next
  // reading don't notice. Nothing is touched when the span is already as wanted: the page may be watched for changes.
  function setPieces(el, pieces) {
    if (pieces.length < 2) {
      if (el.className === 'flr-whole') { el.className = 'flr-s'; el.textContent = el.textContent; }
      return [el];
    }
    const now = Array.from(el.children);
    if (el.className === 'flr-whole' && now.length === pieces.length && now.every((c, i) => c.textContent === pieces[i])) return now;
    const spans = pieces.map(t => { const span = document.createElement('span'); span.className = 'flr-s'; span.textContent = t; return span; });
    el.className = 'flr-whole';
    delete el.dataset.i;
    el.replaceChildren(...spans);
    return spans;
  }
  // the steps a whole sentence {text, els} is practised in: itself, or its parts
  function stepsOf(whole) {
    const raw = whole.els.length ? rawText(whole.els) : whole.text;
    const starts = S.split ? partStarts(raw) : [0], ends = [...starts.slice(1), raw.length];
    if (starts.length < 2) {
      whole.els.forEach(el => setPieces(el, [el.textContent]));
      return [{ text: whole.text, els: whole.els, whole }];
    }
    const steps = starts.map((s, p) => ({ text: sentenceText(raw.slice(s, ends[p])), els: [], whole }));
    let pos = 0;
    whole.els.forEach(el => {
      const text = el.textContent, from = pos + ('br' in el.dataset ? LINE.length : 0), to = pos = from + text.length;
      const within = steps.filter((_, p) => starts[p] < to && ends[p] > from);
      const cuts = starts.filter(s => s > from && s < to);
      const spans = setPieces(el, [from, ...cuts].map((s, k) => text.slice(s - from, (k < cuts.length ? cuts[k] : to) - from)));
      within.forEach((step, k) => step.els.push(spans[k]));
    });
    return steps;
  }
  // The steps of a text, given its whole sentences; the current one is the first step of sentence `cur`. A position is
  // always saved as the index of the whole sentence (whole.i), so it means the same with the switch on or off.
  function setSteps(wholes, cur) {
    wholes.forEach((w, i) => { w.i = i; });
    S.sentences = wholes.flatMap(stepsOf);
    S.sentences.forEach((s, i) => s.els.forEach(el => { el.dataset.i = i; }));
    S.cur = Math.max(0, S.sentences.findIndex(s => s.whole.i === cur));
  }
  // «Ділити довгі речення»: the same text, from the same sentence; the page isn't read again
  function toggleSplit() {
    S.split = !S.split; store.set('split', S.split);
    silence();
    S.note = '';
    if (S.sentences.length) setSteps([...new Set(S.sentences.map(s => s.whole))], S.sentences[S.cur].whole.i);
    resetSentence();
    update();
    if (dictating()) els.input.focus();
  }

  // ---------- find the main text on any page ----------
  const BLOCKS = 'p,li,blockquote,dd,dt,figcaption,h1,h2,h3,h4,h5,h6';
  const MARKED = '[data-flr-block]'; // any other element that holds text of its own (see wideBlocks)
  const OWN_UI = '#flr-panel,#flr-pop,#flr-launch,#flr-mini';
  const EXCL = 'nav,aside,form,pre,button,select,textarea,script,style,noscript,svg,math,table,header,footer,' +
    '[role=navigation],[role=banner],[role=contentinfo],[role=complementary],[role=search],[aria-hidden=true],[hidden],' + OWN_UI;
  const visible = el => el.getClientRects().length > 0;
  const linkDensity = el => {
    const t = el.textContent.trim().length || 1;
    return Array.from(el.querySelectorAll('a')).reduce((s, a) => s + a.textContent.trim().length, 0) / t;
  };
  function excluded(el, container, excl = EXCL) {
    const ex = el.closest(excl);
    if (!ex) return false;
    // <header>/<footer> inside the article itself (e.g. the post title) are fine
    return !(/^(HEADER|FOOTER)$/.test(ex.tagName) && container !== document.body && container.contains(ex) && ex !== container);
  }
  // Inside or next to the article but not part of it: captions and photo credits, footnote and reference lists, lists
  // of other articles ("Most viewed"), a photo or a video with the text around it. Named by the element or by a whole
  // word in its id, class or data-* name ("credit-caption", "most-viewed"; not "incredible" or "has-captions").
  const BESIDE = 'figcaption,.references,.reflist,.refbegin,.footnotes,.thumbcaption,' +
    '[role=doc-endnotes],[role=doc-bibliography],[role=doc-footnote]';
  const BESIDE_NAME = /(^|[^a-z])(caption|credits?|most-?(viewed|popular|read)|related|recirc)([^a-z]|$)/;
  const BESIDE_ATTRS = ['id', 'class', 'data-component', 'data-link-name', 'data-testid'];
  const MEDIA = 'img,picture,video,iframe,canvas,svg';
  function besideArticle(b, container) {
    const quote = b.closest('blockquote');
    for (let e = b; e && e !== container; e = e.parentElement) {
      if (e.matches(BESIDE) || BESIDE_ATTRS.some(a => BESIDE_NAME.test((e.getAttribute(a) || '').toLowerCase()))) return true;
      if (e.tagName === 'FIGURE' && e.querySelector(MEDIA) && !(quote && e.contains(quote))) return true; // a quote set as a figure is read
    }
    return false;
  }
  // The headings that start the matter after an article (as on Wikipedia, in a few languages): reading stops before the
  // first of them that only such headings follow, so a "Notes" section in the middle of an article is read.
  const END_HEADING = new RegExp('^(references|notes|notes and references|references and notes|footnotes|citations|sources|' +
    'bibliography|literature|works cited|see also|further reading|external links|примітки|джерела|література|посилання|' +
    'див\\. також|дивіться також|примечания|источники|литература|ссылки|см\\. также|einzelnachweise|anmerkungen|literatur|' +
    'siehe auch|weblinks|notes et références|références|voir aussi|liens externes|bibliographie|referencias|notas|' +
    'véase también|enlaces externos|bibliografía|voci correlate|collegamenti esterni|bibliografia|przypisy|zobacz też|' +
    'linki zewnętrzne)$');
  const headingText = h => h.textContent.replace(/\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').replace(/:$/, '').trim().toLowerCase();
  function endMatter(headings) {
    const level = h => +h.tagName[1];
    return headings.find((h, i) => END_HEADING.test(headingText(h)) &&
      headings.slice(i + 1).every(n => level(n) > level(h) || END_HEADING.test(headingText(n)))) || null;
  }
  const follows = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); // b comes after a

  // Text laid out on the page but out of sight: placed off the page (position: absolute; left: -9999px), clipped to
  // nothing or squeezed into a pixel (text for screen readers only). The answers are kept during one scan of the page.
  let scan = null; // {hidden: Map element → boolean, text: Map block → ownText, data: Map table → boolean} while the page is being read
  function unseen(el) {
    if (scan && scan.hidden.has(el)) return scan.hidden.get(el);
    const cs = getComputedStyle(el), r = el.getBoundingClientRect();
    const clip = /rect\(([^)]*)\)/.exec(cs.clip), c = clip && clip[1].split(/[\s,]+/).map(parseFloat); // top right bottom left
    // off the page: only a placed element counts; text in a box that scrolls is merely out of view
    const offPage = /^(absolute|fixed)$/.test(cs.position) && (r.width > 0 || r.height > 0) &&
      (r.right + (cs.position === 'fixed' ? 0 : Math.max(0, scrollX)) <= 0 || r.bottom + (cs.position === 'fixed' ? 0 : scrollY) <= 0);
    const hidden = offPage || /inset\(\s*(50|100)%\s*\)/.test(cs.clipPath) || !!c && (c[1] - c[3] <= 1 || c[2] - c[0] <= 1) ||
      cs.overflow !== 'visible' && (r.width <= 1 || r.height <= 1);
    if (scan) scan.hidden.set(el, hidden);
    return hidden;
  }
  // el is visibility: hidden, or it or one of its ancestors below `top` is out of sight
  function unseenBelow(el, top) {
    if (getComputedStyle(el).visibility === 'hidden') return true;
    for (let e = el; e && e !== top; e = e.parentElement) if (unseen(e)) return true;
    return false;
  }
  function findContainer() {
    const score = new Map();
    const add = (el, v) => { if (el && el !== document.documentElement) score.set(el, (score.get(el) || 0) + v); };
    document.querySelectorAll('p,li,blockquote').forEach(p => {
      if (p.closest(EXCL) || !visible(p)) return;
      const len = p.textContent.replace(/\s+/g, ' ').trim().length;
      if (len < 40 || linkDensity(p) > 0.5) return;
      const w = p.tagName === 'LI' ? 0.5 : 1;
      add(p.parentElement, len * w);
      add(p.parentElement && p.parentElement.parentElement, len * w / 2);
      add(p.parentElement && p.parentElement.parentElement && p.parentElement.parentElement.parentElement, len * w / 4);
    });
    let best = null, bestScore = 0;
    score.forEach((v, el) => { if (v > bestScore) { best = el; bestScore = v; } });
    // prefer an enclosing <article>/<main> so the title and short paragraphs are included
    const sem = best && best.closest('article,main,[role=main]');
    return sem || best || document.body;
  }
  // A Jira Cloud issue page (it has Jira's description field): only the issue's own text is read, i.e. the summary, the
  // description and the comment bodies, in page order. Labels, other fields and comment headers are left out. For a user
  // who can edit, Jira wraps each editable field in an inline-edit <form role="presentation">, even in read view, so
  // forms don't exclude anything here. An open editor is never read or wrapped, its read-only parts included.
  const JIRA_DESC = '[data-testid="issue.views.field.rich-text.description"]';
  const JIRA_ROOTS = JIRA_DESC + ',[data-testid="issue.views.issue-base.foundation.summary.heading"],' +
    '[data-testid^="issue-comment-base.ui.comment.ak-comment."][data-testid$="-body"]';
  const JIRA_EXCL = EXCL.split(',').filter(s => s !== 'form').join(',');
  const EDITOR = '[contenteditable]:not([contenteditable=false])';
  function jiraBlocks() {
    return Array.from(document.querySelectorAll(BLOCKS)).filter(b => {
      const root = b.closest(JIRA_ROOTS);
      return root && !b.closest(EDITOR) && !excluded(b, root, JIRA_EXCL) && worthReading(b, root);
    });
  }
  // The blocks of the article, in page order. Only reads the page (layout included; the wider search also marks blocks);
  // the caller wraps them afterwards.
  function findBlocks() {
    const blocks = ordinaryBlocks();
    if (IS_FABULANG || document.querySelector(JIRA_DESC) || blocks.some(b => !/^H\d$/.test(b.tagName))) return blocks;
    const wide = wideBlocks(); // no text, or headings only
    if (!wide.length) return blocks;
    const title = blocks.find(b => b.tagName === 'H1' && follows(b, wide[0]));
    return title && !wide.includes(title) ? [title, ...wide] : wide;
  }
  function ordinaryBlocks() {
    if (document.querySelector(JIRA_DESC)) return jiraBlocks();
    const container = findContainer();
    const article = b => !excluded(b, container) && !besideArticle(b, container) && worthReading(b, container);
    // read after `lo` (or from `first` on), up to `end`
    let lo = null, first = null, end = endMatter(Array.from(container.querySelectorAll('h2,h3')).filter(article));
    if (IS_FABULANG) { // the story only: from its first paragraph, after the title and the site's instructions, to the quiz
      lo = document.querySelector('h1');
      const quiz = Array.from(document.querySelectorAll('h2,h3')).find(h => /quiz/i.test(h.textContent));
      if (quiz && (!end || follows(quiz, end))) end = quiz;
      first = Array.from(container.querySelectorAll('p')).find(p => (!lo || follows(lo, p)) && (!end || follows(p, end)) && article(p)) || null;
    }
    return Array.from(container.querySelectorAll(BLOCKS)).filter(b => {
      if (first ? b !== first && !follows(first, b) : lo && !follows(lo, b)) return false;
      if (end && !follows(b, end)) return false;
      return article(b);
    });
  }
  // The fallback for a page without ordinary paragraphs: its text may stand in a layout table and in any element (<div>,
  // <td>, <body>). Every element that holds text of its own is marked, so that it counts as a block from now on.
  const WIDE_EXCL = EXCL.split(',').filter(s => s !== 'table').join(',');
  const COPYRIGHT = /^\s*(©|\(c\)|copyright\b)/i; // a page's footer, whatever element it is in
  function wideBlocks() {
    const units = new Set();
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const n = w.currentNode;
      if (!n.data.trim() || n.parentElement.closest(OWN_UI)) continue;
      let el = n.parentElement.closest(BLOCKS);
      if (!el) {
        for (el = n.parentElement; el !== document.body && inline(el);) el = el.parentElement;
        el.dataset.flrBlock = '';
      }
      units.add(el);
    }
    const readable = (b, root) => !excluded(b, root, WIDE_EXCL) && !inDataTable(b) && worthReading(b, root) && ownLinkShare(b) <= 0.6 &&
      !COPYRIGHT.test(ownString(b));
    // how much text every element holds, counting only what looks like prose
    const size = new Map();
    units.forEach(b => {
      const len = ownLength(b);
      if (len < 40 || !readable(b, document.body)) return;
      for (let e = b; e && e !== document.documentElement; e = e.parentElement) size.set(e, (size.get(e) || 0) + len);
    });
    if (!size.size) return [];
    // the smallest element that holds nearly all of it: one long text, or all the comments of a page
    let root = document.body;
    for (let e = root; e;) { root = e; e = Array.from(e.children).find(c => (size.get(c) || 0) >= 0.8 * size.get(root)); }
    root = root.closest('article,main,[role=main]') || root;
    const article = b => root.contains(b) && readable(b, root) && !besideArticle(b, root);
    const blocks = Array.from(units).filter(article);
    const end = endMatter(blocks.filter(b => /^H[23]$/.test(b.tagName)));
    return end ? blocks.filter(b => follows(b, end)) : blocks;
  }
  const display = el => getComputedStyle(el).display;
  const inline = el => /^(inline|ruby|contents)/.test(display(el));
  const ownLength = (b, sel) => ownText(b).reduce((s, p) => s + (p.data && (!sel || p.parentElement.closest(sel)) ? p.data.trim().length : 0), 0);
  const ownLinkShare = b => ownLength(b, 'a') / (ownLength(b) || 1);
  // a table of facts rather than one that lays out the page: it has header cells or a caption, or at least two rows with
  // text in several cells, none of them long
  function dataTable(t) {
    const text = c => c.textContent.trim();
    const own = sel => Array.from(t.querySelectorAll(sel)).some(e => e.closest('table') === t);
    if (/^(presentation|none)$/.test(t.getAttribute('role'))) return false;
    if (own('th,caption,thead')) return true;
    if (t.querySelector('table')) return false;
    const rows = Array.from(t.rows).map(r => Array.from(r.cells).filter(c => /[\p{L}\p{N}]/u.test(text(c)))).filter(cells => cells.length > 1);
    return rows.length > 1 && !rows.some(cells => cells.some(c => text(c).length > 300));
  }
  function inDataTable(b) {
    for (let t = b.closest('table'); t; t = t.parentElement.closest('table')) {
      if (!scan.data.has(t)) scan.data.set(t, dataTable(t));
      if (scan.data.get(t)) return true;
    }
    return false;
  }
  // a block worth reading: shown, with letters of its own, not a list of links; `root`: the part of the page read
  function worthReading(b, root) {
    if (!visible(b) || unseenBelow(b, root)) return false;
    if (!/[\p{L}]/u.test(ownString(b))) return false;
    if (/^(P|LI|DD|DT)$/.test(b.tagName) && linkDensity(b) > 0.6) return false; // menus, tag lists, TOCs
    return true;
  }
  // the text nodes that belong to this block (not to a nested block like a sub-list item), without text out of sight, and
  // between them LINE for every line break (<br>) and, in a marked block, PARAGRAPH for everything shown that isn't inline
  const LINE = '\n', PARAGRAPH = '\n\n';
  function ownText(block) {
    if (scan && scan.text.has(block)) return scan.text.get(block);
    const parts = [], marked = block.matches(MARKED);
    const w = document.createTreeWalker(block, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: n => {
        if (n.nodeType === 1 && n.tagName !== 'BR' && !(marked && !inline(n) && display(n) !== 'none')) return NodeFilter.FILTER_SKIP;
        const pe = n.parentElement;
        if (!pe || pe.closest(BLOCKS + ',' + MARKED) !== block) return NodeFilter.FILTER_REJECT;
        if (pe.closest('pre,script,style,button,svg,textarea,[aria-hidden=true],' + OWN_UI)) return NodeFilter.FILTER_REJECT;
        if (unseenBelow(pe, block)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    while (w.nextNode()) { const n = w.currentNode; parts.push(n.nodeType === 3 ? n : n.tagName === 'BR' ? LINE : PARAGRAPH); }
    if (scan) scan.text.set(block, parts);
    return parts;
  }
  const ownString = b => ownText(b).map(p => p.data || '').join('');
  // wrap each sentence's text in <span class="flr-s"> pieces without touching links/formatting
  function wrapBlock(block) {
    if (block.dataset.flrDone) { // already wrapped earlier: collect existing spans
      const map = new Map();
      block.querySelectorAll('.flr-s[data-k],.flr-whole').forEach(el => {
        if (el.closest(BLOCKS + ',' + MARKED) !== block) return;
        const k = el.dataset.k; if (!map.has(k)) map.set(k, []); map.get(k).push(el);
      });
      map.forEach(els => S.sentences.push({ text: sentenceText(rawText(els)), els }));
      if (map.size) return; // none left: the page rendered the block's text again, so it is wrapped anew
    }
    // a line break counts as a space between words; two in a row end the paragraph, and with it the sentence
    let raw = '', line = 0, from = 0; const nodes = [], starts = [], afterBreak = new Set(), ranges = [];
    const endParagraph = () => { sentenceRanges(raw.slice(from)).forEach(r => ranges.push({ s: from + r.s, e: from + r.e })); from = raw.length; };
    ownText(block).forEach(p => {
      if (p.data !== undefined) { nodes.push(p); starts.push(raw.length); raw += p.data; return; }
      if (p === PARAGRAPH || !raw.slice(line).trim()) endParagraph(); // nothing since the last break
      raw += LINE; line = raw.length;
      afterBreak.add(line);
    });
    endParagraph();
    if (!ranges.length) return;
    const base = S.sentences.length;
    ranges.forEach(r => S.sentences.push({ text: sentenceText(raw.slice(r.s, r.e)), els: [] }));
    nodes.forEach((n, ni) => {
      const ns = starts[ni], ne = ns + n.data.length;
      const frag = document.createDocumentFragment();
      let pos = ns, touched = false;
      ranges.forEach((r, ri) => {
        const s = Math.max(r.s, ns), e = Math.min(r.e, ne);
        if (s >= e) return;
        touched = true;
        if (s > pos) frag.appendChild(document.createTextNode(raw.slice(pos, s)));
        const span = document.createElement('span');
        span.className = 'flr-s';
        span.dataset.k = ri;
        if (afterBreak.has(s)) span.dataset.br = ''; // the space before it isn't in any span: kept for the next reading
        span.textContent = raw.slice(s, e);
        frag.appendChild(span);
        S.sentences[base + ri].els.push(span);
        pos = e;
      });
      if (!touched) return;
      if (pos < ne) frag.appendChild(document.createTextNode(raw.slice(pos, ne)));
      n.parentNode.replaceChild(frag, n);
    });
    block.dataset.flrDone = '1';
  }

  // sentences of a text that isn't on the page as blocks (a selection, the clipboard); a line break ends a sentence
  function textSentences(text) {
    const out = [];
    text.split(/\n+/).forEach(line => splitSentences(line).forEach(t => out.push({ text: t, els: [] })));
    return out;
  }

  // ---------- selection ----------
  // A selection inside a text field: Chrome's getSelection() gives its text but not where it is (the range sits on
  // <body>), so the field is returned with it: {el, text}. A password field or one of the panel's own fields gives
  // no text. null when the focus isn't in a text field.
  const TEXT_INPUT = /^(text|search|url|email|tel|password)$/;
  function fieldSelection() {
    const f = document.activeElement;
    if (!f || !(f.tagName === 'TEXTAREA' || f.tagName === 'INPUT' && TEXT_INPUT.test(f.type))) return null;
    const hidden = f.type === 'password' || !!f.closest('#flr-panel,#flr-pop');
    return { el: f, text: hidden ? '' : f.value.slice(f.selectionStart, f.selectionEnd) };
  }
  function selectedText() {
    const fs = fieldSelection();
    if (fs) return fs.text;
    const sel = window.getSelection && window.getSelection();
    if (!sel || !sel.rangeCount) return '';
    const range = sel.getRangeAt(0), start = range.startContainer;
    if ((start.nodeType === 1 ? start : start.parentElement || document.body).closest(OWN_UI)) return '';
    // a selection of the whole page, or one that ends in the panel: without the app's own text. toString() leaves out
    // what isn't shown, so that is hidden for a moment (nothing is painted meanwhile)
    const own = Array.from(document.querySelectorAll(OWN_UI)).filter(el => range.intersectsNode(el));
    const shown = own.map(el => el.style.display);
    own.forEach(el => { el.style.display = 'none'; });
    const text = sel.toString();
    own.forEach((el, i) => { el.style.display = shown[i]; });
    return text;
  }
  // the selection to read instead of the page: more than a few words; '' if there is none
  function selectionToRead() {
    const t = selectedText().trim();
    return t.length > 30 && /[\p{L}\p{N}]/u.test(t) ? t : '';
  }
  // the selection there was when the current text was taken: only another one is new (see open)
  let seenSelection = '';

  function unhighlight() { S.sentences.forEach(s => s.els.forEach(el => el.classList.remove('flr-cur', 'flr-blur'))); }

  // useSelection: a selection is read instead of the page (when the panel opens)
  function prepare(useSelection) {
    unhighlight();
    S.sentences = [];
    S.note = ''; S.trFor = -1;
    const sel = seenSelection = useSelection ? selectionToRead() : '';
    S.clip = S.picked = !!sel;
    S.wide = false;
    if (sel) {
      S.sentences = textSentences(sel);
      S.cur = 0;
    } else {
      // the page is read (styles, layout) before any block is wrapped, so wrapping doesn't make the browser lay it out again
      scan = { hidden: new Map(), text: new Map(), data: new Map() };
      try {
        const blocks = findBlocks();
        blocks.forEach(wrapBlock);
        // a marked block goes on after the blocks inside it: its sentences are put in page order
        S.wide = blocks.some(b => b.matches(MARKED));
        if (S.wide) S.sentences.sort((a, b) => follows(a.els[0], b.els[0]) ? -1 : 1);
      } finally { scan = null; }
    }
    setSteps(S.sentences, S.cur < S.sentences.length ? S.cur : 0);
    detectLang();
    S.url = address();
    S.posKey = posKey();
  }
  // read the page again, from the position saved for its address
  function reload(useSelection) {
    stop();
    readAgain(useSelection);
  }
  function readAgain(useSelection) {
    clearTimeout(rescanTimer); rescanTimer = 0;
    S.seeking = false;
    S.cur = store.get(posKey(), 0); // the whole sentence's index, until prepare() makes the steps
    resetSentence();
    prepare(useSelection);
  }

  // ---------- the page changing under the panel ----------
  // A single-page app replaces its text without loading a new page (another issue in Jira, Back): the open panel moves
  // to the new text by itself. A new address, or the current sentence gone from the page, means the text read so far is
  // gone: speech stops at once, and the page is read again once it has stopped changing (an app renders a page in steps),
  // from the position saved for the address. Text added below (infinite scroll, "load more") changes nothing. Text from
  // the clipboard or a selection isn't on the page: it stays until the address changes.
  const QUIET = 400, MAX_WAIT = 2000; // ms: the page counts as rendered after QUIET without changes, or after MAX_WAIT
  let rescanTimer = 0, rescanFrom = 0;
  function pageChanged() {
    if (address() !== S.url) return true;
    const s = !S.clip && S.sentences[S.cur];
    return !!(s && s.els.length && !s.els.some(el => el.isConnected));
  }
  // on every change of the page or its address while the panel is open, and before speaking or moving (the current
  // sentence then is the one moved to); returns whether the text read so far is gone (the panel waits for the new one)
  function watchPage() {
    if (!panel || panel.style.display === 'none') return false;
    if (!S.seeking && pageChanged()) loseText();
    if (S.seeking || !S.sentences.length && !S.clip) scheduleRescan(); // no text found yet: maybe it is still loading
    return S.seeking;
  }
  function loseText() {
    unhighlight();
    S.sentences = [];
    S.seeking = true;
    S.note = ''; // e.g. «Кінець тексту» of the text that is gone
    stop();
  }
  function scheduleRescan() {
    const now = Date.now();
    if (!rescanTimer) rescanFrom = now;
    clearTimeout(rescanTimer);
    // nothing is playing (the speech stopped with the text, or there was no text): a word said from the popup goes on
    rescanTimer = setTimeout(() => { readAgain(false); update(); }, Math.min(QUIET, rescanFrom + MAX_WAIT - now));
  }
  // the learner starts with the text there is: what the wider search found isn't replaced any more
  function settle() {
    if (!S.wide) return;
    S.wide = false;
    clearTimeout(rescanTimer); rescanTimer = 0;
  }
  // an app may mark its new language only after its text was read
  function langChanged() {
    const was = S.lang;
    detectLang();
    if (S.lang !== was) { S.trFor = -1; update(); }
  }
  // changes outside the panel and the popup (the panel changes with every update())
  const pageObserver = window.MutationObserver && new MutationObserver(recs => {
    if (recs.some(r => r.type === 'attributes' && r.target === document.documentElement)) langChanged();
    if (recs.some(r => !r.target.closest || !r.target.closest('#flr-panel,#flr-pop'))) { watchPage(); if (S.wide) scheduleRescan(); }
  });

  // ---------- voices ----------
  function scoreVoice(v) {
    let s = 0;
    if (/premium/i.test(v.name)) s += 30;
    if (/enhanced|natural|neural/i.test(v.name)) s += 20;
    if (/google/i.test(v.name)) s += 10;
    if (/samantha|daniel|serena|karen|moira|ava|zoe|evan|nathan/i.test(v.name)) s += 5;
    if (/en-us|en-gb/i.test(v.lang)) s += 2;
    return s;
  }
  // macOS novelty voices: no use for shadowing, so never offered (a saved one falls back to the default)
  const NOVELTY_VOICES = /^(albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox)$/i;
  // the voices that speak a language, the best first; all of them if none does
  function voicesFor(lang) {
    const all = (synth ? synth.getVoices() : []).filter(v => !NOVELTY_VOICES.test(v.name));
    const vs = all.filter(v => v.lang.toLowerCase().startsWith(lang));
    return (vs.length ? vs : all).sort((a, b) => scoreVoice(b) - scoreVoice(a) || a.name.localeCompare(b.name));
  }
  // the voice that reads a language: the one chosen by hand if it is among that language's voices, else the best one
  function voiceFor(lang) {
    const vs = voicesFor(lang), chosen = uri => uri && vs.find(v => v.voiceURI === uri);
    return lang !== pageLang() && chosen(S.otherVoices[lang]) || chosen(S.voiceURI) || vs[0] || null;
  }
  // a voice chosen in «Налаштування» is for the language being read: with text in another language than the page's,
  // the voice chosen for the page's own language stays
  function chooseVoice(uri) {
    if (S.lang === pageLang()) { S.voiceURI = uri; store.set('voice', uri); }
    else { S.otherVoices[S.lang] = uri; store.set('voices', S.otherVoices); }
  }
  // the text being read or the page's language has changed: the text's language, and the voices offered for it
  function detectLang() {
    S.lang = langOf(S.sentences.map(s => s.text).join(' '));
    renderVoices();
  }
  function applyVoice(u, lang) {
    const v = voiceFor(lang);
    if (v) { u.voice = v; u.lang = v.lang; } else { u.lang = lang; }
  }

  // ---------- playback ----------
  const SLOW_RATE = 0.7, SLOW_GAP = 600; // «Спершу повільно»: the slow pass's rate, the pause before the normal pass (ms)
  function clearTimer() { if (S.timer) { clearTimeout(S.timer); S.timer = null; } S.waiting = false; }

  // Every sound and the microphone end here: the sentence, a word said from the popup, «Мій запис» and a recording (kept,
  // not played back), and with them the steps of «Запис у паузі». Whatever is about to speak, play or record calls it
  // first, so there is only ever one of them; only those steps, each starting where the last one ended, needn't.
  function silence() {
    clearTimer();
    S.utter = null;
    S.speaking = false;
    if (synth) synth.cancel();
    if (S.mine) { S.mine.pause(); S.mine = null; }
    cycle = null;
    [mic, saving].forEach(m => { if (m) m.then = null; });
    endRecording();
  }
  function stop() { S.warning = ''; silence(); update(); }
  const playing = () => S.speaking || S.waiting || !!S.mine; // what the main button and Space stop

  // make sentence i the current one (clamped): what every move does, spoken or not; returns the index
  function select(i) {
    i = Math.max(0, Math.min(S.sentences.length - 1, i));
    clearTimer();
    settle();
    if (i !== S.cur) resetSentence();
    S.cur = i;
    S.note = '';
    if (S.trFailed) S.trFor = -1; // the next update() asks again, once
    if (!S.clip) store.set(S.posKey, S.sentences[i].whole.i); // never under another page's address
    return i;
  }

  // the learner asked for the sentence after the last one, or auto-pause has read the last one: nothing more is spoken
  // and the panel says so (the sentence stays as it was; any move clears the note, see select)
  const END_NOTE = 'Кінець тексту';
  function showEnd() { S.note = END_NOTE; stop(); }

  // a move (← →, ⏮ ⏭, a click on a sentence): speaks the sentence, unless «Без голосу» is on; past the last one: showEnd
  function goTo(i) {
    if (watchPage() || !S.sentences.length) return;
    if (i >= S.sentences.length) return showEnd();
    S.warning = '';
    if (!silent()) return speak(i);
    select(i);
    if (watchPage()) return; // the sentence moved to is no longer on the page
    S.follow = true; // nothing is spoken, so update() scrolls to the sentence once
    stop(); // a sentence still being spoken is cut off
  }

  function speak(i) {
    if (watchPage() || !S.sentences.length) return;
    i = select(i);
    silence();
    if (!synth) { update(); alert('Цей браузер не підтримує озвучування (speechSynthesis).'); return; }
    S.speaking = true; // also through the pause between the slow and the normal pass
    if (!S.slowFirst || S.rate <= SLOW_RATE) return speakPass(i, S.rate);
    speakPass(i, SLOW_RATE, () => { S.timer = setTimeout(() => { S.timer = null; speakPass(i, S.rate); }, SLOW_GAP); });
  }

  // one reading of sentence i at `rate`; then `after()` (the slow pass: the normal one follows), or the end of playback.
  // Stop or another sentence drops the utterance (S.utter) and the pause timer, so nothing follows.
  function speakPass(i, rate, after) {
    if (watchPage()) return; // e.g. the normal pass after the slow one, on a page that has just changed
    const u = new SpeechSynthesisUtterance(S.sentences[i].text);
    applyVoice(u, S.lang);
    u.rate = rate;
    let started = 0;
    u.onstart = () => { started = performance.now(); };
    u.onend = u.onerror = () => {
      if (S.utter !== u) return;
      S.utter = null;
      if (after) return after();
      S.speaking = false;
      if (S.auto && !autoOff()) {
        const ms = Math.max(1200, (started ? performance.now() - started : 2000) * S.pause);
        if (S.recPause) recordPause(ms); else autoPause(ms);
      }
      update();
    };
    S.utter = u;
    update();
    utterSoon(u);
  }
  // «Авто-пауза»: the learner's turn for `ms`, then the next sentence; it stops after the last one
  function autoPause(ms) {
    if (onLast()) { S.note = END_NOTE; return; }
    S.waiting = true;
    S.timer = setTimeout(() => { S.waiting = false; speak(S.cur + 1); }, ms);
  }
  const onLast = () => S.cur >= S.sentences.length - 1;
  // S.utter, unless it is dropped meanwhile. A small delay: Chrome sometimes drops an utterance queued right after cancel()
  function utterSoon(u) { setTimeout(() => { if (S.utter === u) { synth.resume(); synth.speak(u); } }, 60); }

  const playCur = () => speak(S.cur);
  const next = () => goTo(S.cur + 1);
  const prev = () => goTo(S.cur - 1);
  function togglePlay() { playing() ? stop() : playCur(); }
  // 👁 / V: show the current sentence; in «Диктант» it means "I give up": check what is typed so far
  function reveal() { if (!textHidden()) return; if (dictating()) return checkDictation(); S.revealed = true; update(); }
  // nothing is remembered per sentence: hidden again, and an empty field in «Диктант»
  function resetSentence() {
    if (S.result) hidePop(); // a word of the sentence that was checked
    S.revealed = false;
    S.result = null;
    if (els.input) els.input.value = '';
  }

  // ---------- dictation: compare what was typed with the sentence, word by word ----------
  // A word's key ignores case and punctuation (dashes and slashes separate words); straight and curly apostrophes and
  // quotes are the same. Numbers are compared as written ("5" is not "five").
  function words(text) {
    return text.split(/[\s/‐-―-]+/).map(w => {
      const shown = w.replace(/[‘’ʼ`´]/g, "'").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
      return { shown, key: shown.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '') };
    }).filter(w => w.key);
  }
  // how alike two words look, 0..1 (shared letter pairs)
  function similarity(p, q) {
    const pairs = k => Array.from({ length: k.length + 1 }, (_, x) => (' ' + k + ' ').slice(x, x + 2));
    const A = pairs(p), rest = pairs(q), total = A.length + rest.length;
    let common = 0;
    A.forEach(g => { const k = rest.indexOf(g); if (k >= 0) { common++; rest.splice(k, 1); } });
    return 2 * common / total;
  }
  // between two matched words: pair as many removed and added words as possible as misspellings, the most alike first,
  // keeping the sentence order
  function pairUp(miss, extra, out) {
    const k = miss.length, m = extra.length;
    const pair = (i, j) => 10 + similarity(miss[i].key, extra[j].key);
    const B = Array.from({ length: k + 1 }, () => new Array(m + 1).fill(0)); // B[i][j] = best score of miss[i..], extra[j..]
    for (let i = k - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) B[i][j] = Math.max(B[i + 1][j], B[i][j + 1], pair(i, j) + B[i + 1][j + 1]);
    let i = 0, j = 0;
    while (i < k || j < m) {
      if (i < k && j < m && B[i][j] === pair(i, j) + B[i + 1][j + 1]) { out.push({ kind: 'typo', word: extra[j++].shown, fix: miss[i++].shown }); }
      else if (i < k && (j === m || B[i][j] === B[i + 1][j])) out.push({ kind: 'missing', word: miss[i++].shown });
      else out.push({ kind: 'extra', word: extra[j++].shown });
    }
  }
  // -> [{kind: 'ok' | 'missing' | 'extra' | 'typo', word, fix}] in sentence order: words aligned by their longest common
  // subsequence; a removed word next to an added one is one misspelling (`word` typed, `fix` expected)
  function compareWords(typed, original) {
    const a = words(original), b = words(typed), n = a.length, m = b.length;
    const L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0)); // L[i][j] = LCS of a[i..] and b[j..]
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
      L[i][j] = a[i].key === b[j].key ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    }
    const out = []; let miss = [], extra = [];
    const flush = () => { pairUp(miss, extra, out); miss = []; extra = []; };
    let i = 0, j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && a[i].key === b[j].key) { flush(); out.push({ kind: 'ok', word: a[i].shown }); i++; j++; }
      else if (j < m && (i === n || L[i][j + 1] >= L[i + 1][j])) extra.push(b[j++]);
      else miss.push(a[i++]);
    }
    flush();
    return out;
  }
  // the result line. A missed or misspelled word opens the popup on a click (onResultClick), with its correct form;
  // like a selection, it needs a letter ("5" has nothing to translate)
  function resultHTML(result) {
    return result.map(r => {
      const learn = r.kind === 'typo' ? r.fix : r.kind === 'missing' ? r.word : '';
      const attrs = /\p{L}/u.test(learn) ? ` data-word="${esc(learn)}" title="Клік — переклад: ${esc(learn)}"` : '';
      return `<span class="flr-w flr-${r.kind}"${attrs}>` + (r.kind === 'typo'
        ? `<span class="flr-bad">${esc(r.word)}</span> <span class="flr-fix">${esc(r.fix)}</span>` : esc(r.word)) + '</span>';
    }).join(' ');
  }
  // 👁 / V / Enter in «Диктант»: compare what is typed so far and reveal the sentence; the field keeps focus for the next Enter
  function checkDictation() {
    if (!dictating() || S.result) return;
    S.result = compareWords(els.input.value, S.sentences[S.cur].text);
    S.revealed = true;
    update();
    els.input.focus();
  }

  // ---------- text from the clipboard («З буфера» / C) ----------
  // For text the app can't reach, such as another site's iframe: copy it there, then read it here. Chrome asks once per
  // site to allow reading the clipboard; when that fails, a field takes a Ctrl+V instead (pasting needs no permission).
  async function fromClipboard() {
    let text;
    try { text = await navigator.clipboard.readText(); } catch (e) { showPaste(); return; }
    useText(text);
  }
  // replaces the current text; starts at sentence 1 and never saves its position (the page's saved position is kept).
  // It stays until the next «З буфера» or until the URL changes (the page is read again then, see watchPage).
  function useText(text) {
    if (!/\p{L}/u.test(text || '')) { S.note = 'У буфері немає тексту — скопіюй (Ctrl+C) і спробуй ще'; update(); return; }
    stop();
    unhighlight();
    settle();
    setSteps(textSentences(text), 0);
    detectLang();
    seenSelection = selectionToRead(); // e.g. the text on the page that was copied
    S.clip = true; S.picked = false; S.url = address(); S.trFor = -1; S.note = '';
    resetSentence();
    hidePaste();
    update();
    if (dictating()) els.input.focus();
  }
  function showPaste() { els.paste.value = ''; els.paste.style.display = ''; els.paste.focus(); }
  function hidePaste() { if (els.paste) { els.paste.style.display = 'none'; els.paste.blur(); } }

  // ---------- recording own voice ----------
  // A recording is {stream, rec, then}: `then(recorded)` runs once it is there, `recorded` = whether it holds anything;
  // silence() clears it, so nothing follows a recording that was cut off.
  let mic = null;    // the one being made (S.recording); its stream and rec are null while the microphone is asked for
  let saving = null; // the one that has ended, while its recorder hasn't delivered it yet
  const canRecord = () => !!navigator.mediaDevices && !!window.MediaRecorder;
  // turns the microphone on and starts recording; false if another action or closing came first, throws if it is refused
  async function record(then) {
    const m = mic = { stream: null, rec: null, then };
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (mic !== m) { release(stream); return false; }
      m.stream = stream;
      const rec = new MediaRecorder(stream), chunks = [];
      rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        if (mic === m) endRecording(); // it ended by itself, e.g. the microphone was unplugged
        if (saving === m) saving = null;
        if (chunks.length) {
          if (S.recUrl) URL.revokeObjectURL(S.recUrl);
          S.recUrl = URL.createObjectURL(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }));
        }
        update();
        if (m.then) m.then(chunks.length > 0);
      };
      rec.start();
      m.rec = rec;
      S.recording = true;
      update();
      return true;
    } catch (e) {
      if (mic !== m) return false;
      throw e;
    }
  }
  // M: starts a recording, or ends it and plays it back
  async function toggleRec() {
    if (S.recording) return playMine();
    if (mic) return stop(); // still waiting for the microphone: no longer wanted
    if (!canRecord()) { alert('Запис голосу не підтримується в цьому браузері.'); return; }
    stop();
    try { await record(null); }
    catch (e) {
      stop();
      alert('Немає доступу до мікрофона: ' + e.message);
    }
  }
  const release = stream => stream.getTracks().forEach(t => t.stop());
  // the microphone is off when this returns; the recording itself comes a moment later (onstop)
  function endRecording() {
    if (!mic) return;
    const m = mic;
    mic = null;
    S.recording = false;
    if (m.rec) { saving = m; if (m.rec.state !== 'inactive') m.rec.stop(); }
    if (m.stream) release(m.stream);
  }
  // P: plays the last recording from its start; one still being made ends here and is the one played
  function playMine() {
    if (!S.recUrl && !S.recording && !saving) return;
    stop();
    if (saving) { saving.then = playMine; return; }
    if (S.recUrl) playRecording(update);
  }
  // the last recording, then `after()` unless it is stopped (silence)
  function playRecording(after) {
    const a = S.mine = new Audio(S.recUrl);
    const ended = () => { if (S.mine === a) { S.mine = null; after(); } };
    a.onended = a.onerror = ended;
    a.play().catch(ended);
    update();
  }

  // ---------- «Запис у паузі»: auto-pause with the learner's own voice ----------
  // After a sentence: its pause, recorded -> the sentence again, at the normal speed -> the recording -> the next one.
  // Every step starts when the one before has ended, and silence() ends them all.
  let cycle = null; // {ms}: these steps are running, with a pause of `ms`
  async function recordPause(ms) {
    const c = cycle = { ms };
    S.waiting = true;
    try {
      if (!canRecord()) throw new Error('запис голосу не підтримується в цьому браузері');
      // the pause is counted from here: the microphone is on
      if (await record(compare)) S.timer = setTimeout(() => { S.timer = null; endRecording(); update(); }, ms);
    } catch (e) {
      if (cycle !== c) return;
      silence(); // the learner gets the whole pause, without a recording
      setRecPause(false);
      S.warning = '«Запис у паузі» вимкнено: ' + (canRecord() ? 'немає доступу до мікрофона — ' : '') + e.message;
      autoPause(ms);
      update();
    }
  }
  function compare(recorded) {
    clearTimer(); // still running if the recording ended by itself
    if (!recorded) return moveOn(); // nothing to compare with
    S.speaking = true;
    speakPass(S.cur, S.rate, () => { S.speaking = false; playRecording(moveOn); });
  }
  function moveOn() { onLast() ? showEnd() : speak(S.cur + 1); }
  function setRecPause(on) { S.recPause = on; store.set('recPause', on); }
  const recPauseOff = () => !S.auto || autoOff(); // it is a part of «Авто-пауза»
  // R: applies from the next pause; turned off in the middle of the steps, it leaves the learner an ordinary pause
  function toggleRecPause() {
    if (recPauseOff()) return;
    setRecPause(!S.recPause);
    S.warning = '';
    if (cycle) { const { ms } = cycle; silence(); autoPause(ms); }
    update();
  }

  // ---------- translation (a selected word, the sentence) ----------
  const targetOf = lang => lang === 'uk' ? 'en' : 'uk'; // Ukrainian into English, everything else into Ukrainian
  const trCache = new Map();
  function httpGetJSON(url) {
    if (typeof GM_xmlhttpRequest === 'function') {
      return new Promise((res, rej) => GM_xmlhttpRequest({
        method: 'GET', url,
        onload: r => { try { r.status === 200 ? res(JSON.parse(r.responseText)) : rej(new Error('HTTP ' + r.status)); } catch (e) { rej(e); } },
        onerror: () => rej(new Error('network error')), ontimeout: () => rej(new Error('timeout'))
      }));
    }
    return fetch(url).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  // the translation in MyMemory's answer. Its errors come with HTTP 200 and their text in the translation's place: they
  // are told by its own status, the quota flag or the text of the quota warning
  function myMemoryText(j) {
    const text = (j.responseData && j.responseData.translatedText) || '', status = Number(j.responseStatus);
    if (j.quotaFinished === true || status === 429 || text.startsWith('MYMEMORY WARNING')) throw new Error('вичерпано денний ліміт перекладів');
    if (status !== 200) throw new Error('помилка сервісу' + (status ? ' ' + status : ''));
    return text;
  }
  // lang: the language of the text (the sentence: of the whole text being read, so not detected again)
  async function translate(text, lang = langOf(text)) {
    const target = targetOf(lang), key = lang + ' ' + text.toLowerCase();
    if (trCache.has(key)) return trCache.get(key);
    let result;
    try {
      // Google detects the language itself, except where it is known: on Fabulang, and Ukrainian (not taken for Russian)
      const sl = IS_FABULANG || lang === 'uk' ? lang : 'auto';
      const j = await httpGetJSON('https://translate.googleapis.com/translate_a/single?client=gtx&sl=' + sl + '&tl=' + target +
        '&dt=t&dt=bd&q=' + encodeURIComponent(text));
      result = {
        main: (j[0] || []).map(x => x && x[0]).filter(Boolean).join(''),
        dict: (j[1] || []).map(d => ({ pos: d[0], terms: (d[1] || []).slice(0, 6) }))
      };
    } catch (e) {
      // fallback: MyMemory
      const j = await httpGetJSON('https://api.mymemory.translated.net/get?langpair=' + lang + '|' + target + '&q=' + encodeURIComponent(text));
      result = { main: myMemoryText(j), dict: [] };
    }
    if (!result.main) throw new Error('порожня відповідь');
    trCache.set(key, result);
    return result;
  }
  const POS_UK = { noun: 'ім.', verb: 'дієсл.', adjective: 'прикм.', adverb: 'присл.', pronoun: 'займ.', preposition: 'прийм.',
    conjunction: 'спол.', interjection: 'виг.', abbreviation: 'скор.', phrase: 'фраза', prefix: 'преф.', suffix: 'суф.', article: 'арт.' };

  function speakText(text) {
    if (!synth) return;
    stop();
    const u = new SpeechSynthesisUtterance(text);
    applyVoice(u, langOf(text));
    u.rate = Math.min(S.rate, 0.9);
    S.utter = u;
    utterSoon(u);
  }

  let pop = null, popReq = 0;
  let popWord = null; // the word of the «Диктант» result the popup was opened from: after it the cursor is back in the field
  function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function hidePop() { if (pop) pop.style.display = 'none'; popReq++; }
  function showPop(text, rect, ctx, resultWord = null) {
    ensureStyle();
    popWord = resultWord;
    if (!pop) {
      pop = h('div', { id: 'flr-pop' });
      document.body.appendChild(pop);
      pop.addEventListener('mousedown', e => e.stopPropagation());
      pop.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (popWord && (b || !selecting())) els.input.focus();
        if (!b) return;
        if (b.dataset.a === 'say') speakText(pop.dataset.text);
        if (b.dataset.a === 'close') hidePop();
        if (b.dataset.a === 'save') { saveWord(pop.dataset.text, pop.dataset.tr || '', pop.dataset.ctx || ''); renderSaveBtn(); }
      });
    }
    pop.dataset.text = text;
    pop.dataset.ctx = ctx || '';
    pop.dataset.tr = '';
    pop.innerHTML = `<div class="flr-pop-h"><b>${esc(text)}</b>
      <span><button data-a="say" title="Вимова">🔊</button><button data-a="close" title="Закрити">✕</button></span></div>
      <div class="flr-pop-b">перекладаю…</div>
      <div class="flr-pop-f"><button data-a="save" class="flr-save"></button></div>`;
    renderSaveBtn();
    pop.style.display = 'block';
    placePop(rect);
    const my = ++popReq;
    translate(text).then(r => {
      if (my !== popReq) return;
      pop.dataset.tr = r.main;
      updateWordTr(text, r.main);
      let html = `<div class="flr-pop-main">${esc(r.main)}</div>`;
      if (r.dict.length) {
        html += r.dict.map(d => `<div class="flr-pop-d"><i>${esc(POS_UK[d.pos] || d.pos)}</i> ${d.terms.map(esc).join(', ')}</div>`).join('');
      }
      pop.querySelector('.flr-pop-b').innerHTML = html;
      placePop(rect);
    }).catch(e => {
      if (my !== popReq) return;
      pop.querySelector('.flr-pop-b').textContent = 'Не вдалося перекласти (' + e.message + ').';
    });
  }
  // under the word, else above it; if the panel is in the way of both, beside the panel. Never over the panel,
  // wherever it was moved, and inside the window when there is room. A word in the panel's own text: above the
  // panel, or below it when there is no room above (the panel was moved to the top); with room for neither, beside it.
  function placePop(rect) {
    const w = pop.offsetWidth, ht = pop.offsetHeight, M = 8, vw = window.innerWidth, vh = window.innerHeight;
    const pr = panel && panel.style.display !== 'none' ? panel.getBoundingClientRect() : null;
    const clear = (l, t) => !pr || l >= pr.right + M || l + w <= pr.left - M || t >= pr.bottom + M || t + ht <= pr.top - M;
    const centred = Math.max(M, Math.min(vw - w - M, rect.left + rect.width / 2 - w / 2));
    const inPanel = pr && rect.top >= pr.top && rect.bottom <= pr.bottom && rect.left >= pr.left && rect.right <= pr.right;
    const outside = inPanel && [pr.top - ht - M, pr.bottom + M].find(t => t >= M && t + ht <= vh - M); // never 0
    if (outside) { pop.style.left = centred + 'px'; pop.style.top = outside + 'px'; return; }
    const lefts = [centred].concat(pr ? [pr.left - M - w, pr.right + M].filter(l => l >= M && l + w <= vw - M) : []);
    const tops = [rect.bottom + M, rect.top - ht - M].filter(t => t >= M && t + ht <= vh - M);
    // no free spot (a small window): on the side of the word away from the panel; with the panel below the word (or
    // none), under the word unless that reaches the panel's top or the window's bottom, then above it
    const panelAbove = pr && pr.bottom <= rect.top;
    let left = centred, top = !panelAbove && rect.bottom + M + ht > (pr ? pr.top : vh) - M ? Math.max(M, rect.top - ht - M) : rect.bottom + M;
    found: for (const l of lefts) for (const t of tops) if (clear(l, t)) { left = l; top = t; break found; }
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
  }
  // the part of the panel holding node n that words can be translated from: the sentence (not while «Без тексту»
  // hides it) or, after a «Диктант» check, the original under the result. null for the rest of the panel and outside it
  function translatableArea(n) {
    const el = n && (n.nodeType === 1 ? n : n.parentElement);
    if (!el || !panel || !S.sentences.length) return null;
    if (els.text.contains(el) && !dictating() && !textHidden()) return els.text;
    if (els.orig.contains(el) && S.result) return els.orig;
    return null;
  }
  function onMouseUp(e) {
    if (!IS_FABULANG && !S.collapsed && !(panel && panel.style.display !== 'none')) return;
    if (e.target.closest && e.target.closest('#flr-pop,#flr-launch,#flr-mini')) return;
    if (e.target.closest && e.target.closest('#flr-panel') && !translatableArea(e.target)) return;
    setTimeout(() => {
      const fs = fieldSelection(), sel = window.getSelection();
      const range = !fs && sel && sel.rangeCount ? sel.getRangeAt(0) : null;
      // a selection that reaches into the panel counts only with both ends in the same translatable part of it
      const ends = range ? [range.startContainer, range.endContainer] : [];
      const fromPanel = ends.some(n => panel && panel.contains(n));
      const area = fromPanel && translatableArea(ends[0]);
      if (fromPanel && !(area && area === translatableArea(ends[1]))) { hidePop(); return; }
      const raw = fs ? fs.text : sel ? sel.toString() : '';
      const text = raw.replace(/\s+/g, ' ').trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
      if (!text || text.length > 300 || !/\p{L}/u.test(text)) { hidePop(); return; }
      // in a field: under the field (the word's own position inside it isn't known)
      if (fs) showPop(text, fs.el.getBoundingClientRect(), fieldContext(fs.el));
      // the panel shows exactly the current sentence, or a part of it
      else showPop(text, range.getBoundingClientRect(), fromPanel ? cap(S.sentences[S.cur].whole.text) : contextOf(sel));
    }, 10);
  }
  const selecting = () => !!String(window.getSelection() || '').trim();
  const resultWordAt = e => e.target.closest && e.target.closest('.flr-result [data-word]');
  // a click on a missed or misspelled word of the «Диктант» result. The rest of a double-click leaves the popup as it is
  function onResultClick(e) {
    const w = resultWordAt(e);
    if (!w) return;
    els.input.focus();
    if (popupOpen() && popWord === w) return;
    showPop(w.dataset.word, w.getBoundingClientRect(), cap(S.sentences[S.cur].whole.text), w);
  }
  // a click outside closed a popup opened from the result: the cursor goes back to the field once the click is over,
  // unless the click selected text or went to another control
  function backToField() {
    document.addEventListener('mouseup', () => setTimeout(() => {
      const el = document.activeElement;
      if (selecting() || el && (el.isContentEditable || el.matches('input,textarea,select,button,a,iframe'))) return;
      els.input.focus();
    }), { once: true, capture: true });
  }
  function initTranslator() {
    document.addEventListener('mouseup', onMouseUp);
    document.addEventListener('mousedown', e => {
      if (e.target.closest && e.target.closest('#flr-pop')) return;
      if (popupOpen() && popWord) {
        if (popWord === resultWordAt(e)) return;
        backToField();
      }
      hidePop();
    });
    window.addEventListener('scroll', hidePop, { passive: true });
  }

  // sentence translation shown in the panel
  let trReq = 0; // an answer to an earlier request (another sentence, a text that was replaced) is dropped
  function updateSentenceTr() {
    if (!els.tr) return;
    const show = S.showTr && S.sentences.length && !textHidden();
    els.tr.style.display = show ? '' : 'none';
    if (!show) return;
    const { whole } = S.sentences[S.cur]; // of a part: the sentence it belongs to
    if (S.trFor === whole.i) return;
    const my = ++trReq;
    S.trFor = whole.i; S.trFailed = false;
    els.tr.textContent = '…';
    translate(whole.text, S.lang)
      .then(r => { if (my === trReq) els.tr.textContent = r.main; })
      .catch(e => { if (my === trReq) { S.trFailed = true; els.tr.textContent = 'Не вдалося перекласти (' + e.message + ').'; } });
  }
  function toggleTr() { S.showTr = !S.showTr; store.set('showTr', S.showTr); S.trFor = -1; update(); }

  // ---------- my words list (saved in this browser, for pasting into an AI chat later) ----------
  // userscript: one list shared by all sites (Tampermonkey storage); bookmarklet: per-site browser storage
  const GM_OK = typeof GM_getValue === 'function' && typeof GM_setValue === 'function';
  const loadWords = () => { try { return GM_OK ? JSON.parse(GM_getValue('words', '[]')) : store.get('words', []); } catch (e) { return []; } };
  const saveWords = list => { if (GM_OK) GM_setValue('words', JSON.stringify(list)); else store.set('words', list); };
  const findWord = (list, w) => list.findIndex(x => x.w.toLowerCase() === w.toLowerCase());
  if (GM_OK) { // move words saved by older versions (per-site storage) into the shared list, once
    const old = store.get('words', []);
    if (old.length) {
      const list = loadWords();
      old.forEach(o => { if (findWord(list, o.w) < 0) list.push(o); });
      saveWords(list);
      try { localStorage.removeItem('flr-words'); } catch (e) {}
    }
  }
  function storyTitle() {
    const h1 = document.querySelector('h1');
    return h1 ? h1.textContent.replace(/^\s*(story|історія)\s*:\s*/i, '').trim() : document.title;
  }
  function contextOf(sel) {
    let n = sel.anchorNode; if (!n) return '';
    const el = n.nodeType === 1 ? n : n.parentElement; if (!el) return '';
    const s = el.closest('.flr-s');
    const k = s && S.sentences[+s.dataset.i];
    const known = k && k.els.includes(s) ? k : null; // not when the text came from the clipboard
    return cap(known ? known.whole.text : (el.closest(BLOCKS + ',td,div,' + MARKED) || el).textContent);
  }
  // the sentence of a text field's value that holds the selection
  function fieldContext(f) {
    const v = f.value, r = sentenceRanges(v).find(r => r.e > f.selectionStart);
    return cap(r ? sentenceText(v.slice(r.s, r.e)) : v);
  }
  function cap(t) {
    t = t.replace(/\s+/g, ' ').trim();
    return t.length > 300 ? t.slice(0, 300) + '…' : t;
  }
  function saveWord(w, tr, ctx) {
    const list = loadWords();
    const item = { w, tr, ctx, story: storyTitle(), url: location.href, t: Date.now() };
    const i = findWord(list, w);
    if (i >= 0) list[i] = Object.assign(list[i], { tr: tr || list[i].tr, ctx: ctx || list[i].ctx });
    else list.push(item);
    saveWords(list);
    update();
  }
  function updateWordTr(w, tr) {
    const list = loadWords(); const i = findWord(list, w);
    if (i >= 0 && !list[i].tr) { list[i].tr = tr; saveWords(list); update(); }
  }
  function removeWord(i) { const list = loadWords(); list.splice(i, 1); saveWords(list); update(); }
  function renderSaveBtn() {
    const b = pop && pop.querySelector('.flr-save'); if (!b) return;
    const saved = findWord(loadWords(), pop.dataset.text) >= 0;
    b.textContent = saved ? '✓ У списку' : '➕ У список';
    b.classList.toggle('flr-saved', saved);
  }
  function wordsAsPrompt() {
    const list = loadWords();
    const lines = list.map((x, k) => `${k + 1}. ${x.w}${x.tr ? ' — ' + x.tr : ''}` +
      (x.ctx ? `\n   Контекст: ${x.ctx}${x.story ? ' (' + x.story + ')' : ''}` : ''));
    return 'Додай ці слова й фрази в мою Anki-колоду English. Розпиши кожне з прикладами; речення, де я їх зустрів, — нижче.\n\n' + lines.join('\n');
  }
  async function copyWords() {
    const text = wordsAsPrompt();
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (e) {
      const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;top:-1000px';
      document.body.appendChild(ta); ta.select(); try { ok = document.execCommand('copy'); } catch (e2) {} ta.remove();
    }
    const b = panel.querySelector('[data-a=copy]');
    b.textContent = ok ? '✓ Скопійовано — встав у чат' : 'Не вдалося скопіювати';
    setTimeout(() => { b.textContent = '📋 Копіювати для AI'; }, 2500);
  }
  function clearWords() {
    const n = loadWords().length; if (!n) return;
    if (confirm('Очистити список (' + n + ' слів)?')) { saveWords([]); update(); renderSaveBtn(); }
  }
  // «Мої слова» and «Налаштування» share the space under the buttons: opening one closes the other
  function toggleSection(name) { S.section = S.section === name ? null : name; update(); }
  const toggleList = () => toggleSection('list');
  const toggleSettings = () => toggleSection('settings'); // ⚙ / O: mode, voice, speed and pause
  function renderList() {
    if (!els.list) return;
    const list = loadWords();
    setLabel(els.listBtn, '📒', `Мої слова (${list.length})`);
    const shown = S.section === 'list';
    els.listBtn.classList.toggle('flr-on', shown);
    els.list.style.display = shown ? '' : 'none';
    if (!shown) return;
    els.listItems.innerHTML = list.length ? list.map((x, i) =>
      `<div class="flr-li"><div><b>${esc(x.w)}</b>${x.tr ? ' — ' + esc(x.tr) : ''}<div class="flr-li-c">${esc(x.ctx || '')}</div></div>` +
      `<button data-del="${i}" title="Прибрати">✕</button></div>`).reverse().join('')
      : '<div class="flr-li-c">Поки порожньо. Двічі клікни по слову в тексті → «➕ У список».</div>';
  }

  // ---------- UI ----------
  const CSS = `
  .flr-s{border-radius:4px;transition:background .15s;padding:1px 0}
  .flr-whole{padding:1px 0}
  .flr-reading .flr-s{cursor:pointer}
  .flr-reading .flr-s:hover{background:rgba(255,214,0,.22)}
  .flr-s.flr-cur{background:#ffe066;color:#111;box-shadow:0 0 0 2px #ffe066}
  .flr-s.flr-blur{color:transparent!important;text-shadow:0 0 9px rgba(128,128,128,.95)!important}
  .flr-s.flr-cur.flr-blur{text-shadow:0 0 9px rgba(0,0,0,.6)!important}
  #flr-launch{position:fixed;right:18px;bottom:18px;z-index:2147483646;border:0;border-radius:999px;padding:12px 16px;
    background:#1f6feb;color:#fff;font:600 15px/1 system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.3);cursor:pointer}
  #flr-panel{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:2147483647;width:min(760px,calc(100vw - 20px));
    background:#16181d;color:#eee;border-radius:14px;box-shadow:0 8px 30px rgba(0,0,0,.45);font:14px/1.35 system-ui,sans-serif;padding:12px 14px}
  #flr-panel:focus{outline:none}
  #flr-panel *{box-sizing:border-box;font-family:inherit}
  #flr-panel.flr-sized{transform:none;box-sizing:border-box}
  #flr-panel.flr-sized .flr-text{height:var(--flr-th);min-height:0;max-height:none}
  #flr-panel.flr-sized .flr-check{height:var(--flr-th);overflow:auto}
  #flr-panel .flr-h{position:absolute;z-index:1}
  #flr-panel .flr-h[data-h=n],#flr-panel .flr-h[data-h=s]{left:12px;right:12px;height:8px;cursor:ns-resize}
  #flr-panel .flr-h[data-h=e],#flr-panel .flr-h[data-h=w]{top:12px;bottom:12px;width:8px;cursor:ew-resize}
  #flr-panel .flr-h[data-h*=n]{top:-4px}
  #flr-panel .flr-h[data-h*=s]{bottom:-4px}
  #flr-panel .flr-h[data-h*=e]{right:-4px}
  #flr-panel .flr-h[data-h*=w]{left:-4px}
  #flr-panel .flr-h[data-h=nw],#flr-panel .flr-h[data-h=se]{width:16px;height:16px;cursor:nwse-resize}
  #flr-panel .flr-h[data-h=ne],#flr-panel .flr-h[data-h=sw]{width:16px;height:16px;cursor:nesw-resize}
  #flr-panel{container:flr-panel/inline-size}
  @container flr-panel (width < 572px){
    #flr-panel .flr-lbl{display:none}
    #flr-panel [data-a=auto]::before{content:'🔁'}
    #flr-panel button.flr-main{min-width:0}
  }
  #flr-panel .flr-top{cursor:move;user-select:none;display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;color:#9aa4b2;font-size:12px}
  #flr-panel .flr-text{font-size:17px;color:#fff;min-height:2.6em;max-height:5.4em;overflow:auto;margin-bottom:10px}
  #flr-panel .flr-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
  #flr-panel button{background:#2b2f37;color:#fff;border:1px solid #3a3f49;border-radius:8px;padding:7px 11px;font-size:14px;cursor:pointer}
  #flr-panel button:hover{background:#353a44}
  #flr-panel button.flr-main{background:#1f6feb;border-color:#1f6feb;min-width:96px}
  #flr-panel button.flr-on{background:#2ea043;border-color:#2ea043}
  #flr-panel button.flr-rec{background:#d1242f;border-color:#d1242f}
  #flr-panel button:disabled{opacity:.4;cursor:default}
  #flr-panel select{background:#2b2f37;color:#fff;border:1px solid #3a3f49;border-radius:8px;padding:6px;max-width:210px}
  #flr-panel label{display:flex;align-items:center;gap:5px;color:#c9d1d9;font-size:13px}
  #flr-panel input[type=range]{width:80px}
  #flr-panel .flr-x,#flr-panel .flr-min{background:none;border:0;color:#9aa4b2;font-size:18px;padding:0 4px}
  #flr-panel .flr-top-b{display:flex;gap:4px}
  #flr-mini{position:fixed;right:18px;bottom:18px;z-index:2147483646;display:flex;align-items:center;gap:2px;padding:4px;
    background:#16181d;border-radius:999px;box-shadow:0 4px 14px rgba(0,0,0,.35);font:600 14px/1 system-ui,sans-serif}
  #flr-mini button{background:none;border:0;color:#eee;font:inherit;padding:8px 10px;border-radius:999px;cursor:pointer}
  #flr-mini button:hover{background:#2b2f37}
  #flr-mini .flr-mini-x{color:#9aa4b2;padding:8px}
  #flr-panel .flr-keys{margin-top:8px;color:#7d8590;font-size:11.5px}
  #flr-panel .flr-sep{flex:1}
  #flr-panel .flr-in,#flr-panel .flr-paste{width:100%;background:#0d1117;color:#fff;border:1px solid #3a3f49;border-radius:8px;padding:8px 10px;font-size:16px;outline:none}
  #flr-panel .flr-in:focus,#flr-panel .flr-paste:focus{border-color:#1f6feb}
  #flr-panel .flr-result{font-size:17px;margin-top:8px}
  #flr-panel .flr-ok{color:#3fb950}
  #flr-panel .flr-missing{color:#8b949e;text-decoration:line-through}
  #flr-panel .flr-extra,#flr-panel .flr-bad{color:#f85149}
  #flr-panel .flr-fix{color:#e6edf3;text-decoration:underline #3fb950}
  #flr-panel .flr-result [data-word]{cursor:pointer}
  #flr-panel .flr-orig{color:#9aa4b2;font-size:14.5px;margin-top:4px}
  #flr-panel .flr-dict{margin-bottom:10px}
  #flr-panel .flr-tr{font-size:14.5px;color:#9ecbff;margin:-4px 0 10px}
  #flr-panel .flr-paste{margin-bottom:10px}
  #flr-panel .flr-note{font-size:13.5px;color:#f2cc60;margin:-4px 0 10px}
  #flr-pop{position:fixed;z-index:2147483647;display:none;max-width:340px;min-width:180px;background:#fff;color:#1d1f23;
    border:1px solid #d0d7de;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.22);padding:9px 11px;font:14px/1.4 system-ui,sans-serif}
  #flr-pop .flr-pop-h{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px}
  #flr-pop .flr-pop-h b{font-size:15px}
  #flr-pop button{background:none;border:0;cursor:pointer;font-size:15px;padding:2px 4px;color:#57606a}
  #flr-pop .flr-pop-main{font-size:16px;font-weight:600;color:#0b57d0}
  #flr-pop .flr-pop-d{margin-top:3px;color:#424a53}
  #flr-pop .flr-pop-d i{color:#8c959f;margin-right:3px}
  #flr-pop .flr-pop-f{margin-top:7px;border-top:1px solid #eaeef2;padding-top:6px}
  #flr-pop .flr-save{font-size:13.5px;color:#0b57d0;font-weight:600;padding:2px 0}
  #flr-pop .flr-save.flr-saved{color:#1a7f37}
  #flr-panel .flr-list,#flr-panel .flr-set{margin-top:10px;border-top:1px solid #30363d;padding-top:8px}
  #flr-panel .flr-items{max-height:32vh;overflow:auto;margin-top:6px}
  #flr-panel .flr-li{display:flex;justify-content:space-between;gap:8px;padding:5px 2px;border-bottom:1px solid #262a31}
  #flr-panel .flr-li button{background:none;border:0;color:#9aa4b2;padding:0 4px}
  #flr-panel .flr-li-c{color:#8b949e;font-size:12.5px}
  #flr-panel .flr-site{margin-top:6px}
  `;

  let panel, launch, mini, els = {};

  // a button's icon and its label; a narrow panel shows only the icon (the label is .flr-lbl)
  function setLabel(b, icon, label) {
    if (b.textContent !== icon + ' ' + label) b.innerHTML = icon + '<span class="flr-lbl"> ' + esc(label) + '</span>';
  }
  function h(tag, attrs, html) {
    const e = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => (k === 'class' ? (e.className = v) : e.setAttribute(k, v)));
    if (html != null) e.innerHTML = html;
    return e;
  }

  function buildUI() {
    ensureStyle();

    panel = h('div', { id: 'flr-panel', tabindex: '-1', style: 'display:none' }); // shown, and focused, by open()
    panel.innerHTML = `
      <div class="flr-top"><span><span class="flr-count"></span><span class="flr-mode"></span> · Shadow Reader v${VERSION}</span><span class="flr-state"></span>
        <span class="flr-top-b"><button class="flr-min" title="Згорнути: лише переклад слів (H)">▁</button>
        <button class="flr-x" title="Закрити (Esc двічі)">✕</button></span></div>
      <div class="flr-text"></div>
      <div class="flr-note" style="display:none"></div>
      <input class="flr-paste" type="text" placeholder="Встав текст: Ctrl+V" autocomplete="off" style="display:none">
      <div class="flr-dict" style="display:none">
        <input class="flr-in" type="text" placeholder="Напиши, що почув(-ла), і натисни Enter" autocomplete="off" autocapitalize="off" spellcheck="false">
        <div class="flr-check"><div class="flr-result"></div><div class="flr-orig"></div></div>
      </div>
      <div class="flr-tr" style="display:none"></div>
      <div class="flr-row">
        <button data-a="prev" title="Попереднє (←)">⏮</button>
        <button data-a="play" class="flr-main" title="Слухати / повторити (Пробіл)"></button>
        <button data-a="next" title="Наступне (→)">⏭</button>
        <button data-a="reveal" title="Показати текст (V)">👁</button>
        <button data-a="auto" title="Авто: читає далі сам, лишаючи паузу для повторення (A)"><span class="flr-lbl">Авто-пауза</span></button>
        <button data-a="recpause" title="Запис у паузі: авто-пауза записує тебе, потім звучать речення і твій запис (R)">⏺</button>
        <button data-a="slow" title="Спершу повільно: кожне речення спершу на 0.7×, потім на твоїй швидкості (S)">🐢</button>
        <button data-a="mute" title="Без голосу: перехід між реченнями без озвучки (N)">🔇</button>
        <button data-a="rec" title="Записати себе (M)"></button>
        <button data-a="mine" title="Прослухати свій запис (P)">▶<span class="flr-lbl"> Мій запис</span></button>
        <button data-a="tr"></button>
        <button data-a="list" title="Збережені слова (L)"></button>
        <button data-a="clip" title="Читати скопійований текст (C): для тексту, який програма не бачить на сторінці">📋<span class="flr-lbl"> З буфера</span></button>
        <button data-a="settings" title="Налаштування (O)">⚙</button>
      </div>
      <div class="flr-set" style="display:none"><div class="flr-row">
        <label>Режим <select data-a="mode">${Object.entries(MODES).map(([k, m]) => `<option value="${k}">${m.label}</option>`).join('')}</select></label>
        <label>Голос <select data-a="voice"></select></label>
        <label>Швидкість <input type="range" data-a="rate" min="0.5" max="1.3" step="0.05"><span class="flr-rate"></span></label>
        <label title="Скільки часу лишати на повторення в авто-режимі (× довжина речення)">Пауза <input type="range" data-a="pause" min="1" max="3" step="0.25"><span class="flr-pause"></span></label>
        <button data-a="split" role="switch" title="Речення, довші за ${LONG} символів, читати частинами: після ком, крапок з комою, двокрапок і тире">Ділити довгі речення</button>
      </div></div>
      <div class="flr-list" style="display:none">
        <div class="flr-row"><button data-a="copy" class="flr-main">📋 Копіювати для AI</button><button data-a="clear">🗑 Очистити</button></div>
        ${GM_OK ? '' : `<div class="flr-li-c flr-site">Список лише цього сайту (${esc(location.host)}): на інших сайтах — свої</div>`}
        <div class="flr-items"></div>
      </div>
      <div class="flr-keys"></div>
      ${['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map(d => `<div class="flr-h" data-h="${d}"></div>`).join('')}`;
    document.body.appendChild(panel);
    // the collapsed panel: only word translation works until it is expanded
    mini = h('div', { id: 'flr-mini', style: 'display:none' },
      '<button class="flr-mini-open" title="Розгорнути Shadow Reader (H)">🎧 Розгорнути</button>' +
      '<button class="flr-mini-x" title="Закрити Shadow Reader">✕</button>');
    mini.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.classList.contains('flr-mini-x')) close(); else expand();
    });
    document.body.appendChild(mini);

    els = {
      count: panel.querySelector('.flr-count'), modeName: panel.querySelector('.flr-mode'), state: panel.querySelector('.flr-state'), text: panel.querySelector('.flr-text'),
      tr: panel.querySelector('.flr-tr'), trBtn: panel.querySelector('[data-a=tr]'),
      settings: panel.querySelector('.flr-set'), settingsBtn: panel.querySelector('[data-a=settings]'),
      list: panel.querySelector('.flr-list'), listItems: panel.querySelector('.flr-items'), listBtn: panel.querySelector('[data-a=list]'),
      play: panel.querySelector('[data-a=play]'), reveal: panel.querySelector('[data-a=reveal]'), auto: panel.querySelector('[data-a=auto]'),
      recPause: panel.querySelector('[data-a=recpause]'), slow: panel.querySelector('[data-a=slow]'), mute: panel.querySelector('[data-a=mute]'), rec: panel.querySelector('[data-a=rec]'),
      mine: panel.querySelector('[data-a=mine]'), voice: panel.querySelector('[data-a=voice]'), mode: panel.querySelector('[data-a=mode]'),
      note: panel.querySelector('.flr-note'), paste: panel.querySelector('.flr-paste'),
      keys: panel.querySelector('.flr-keys'), dict: panel.querySelector('.flr-dict'), input: panel.querySelector('.flr-in'),
      result: panel.querySelector('.flr-result'), orig: panel.querySelector('.flr-orig'), check: panel.querySelector('.flr-check'),
      rate: panel.querySelector('[data-a=rate]'), rateV: panel.querySelector('.flr-rate'),
      pause: panel.querySelector('[data-a=pause]'), pauseV: panel.querySelector('.flr-pause'),
      split: panel.querySelector('[data-a=split]')
    };
    els.rate.value = S.rate; els.pause.value = S.pause; els.mode.value = S.mode;

    panel.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.del != null) { removeWord(+b.dataset.del); renderSaveBtn(); return; }
      if (b.classList.contains('flr-x')) return close();
      if (b.classList.contains('flr-min')) return collapse();
      ({ prev, next, play: togglePlay, reveal, auto: toggleAuto, recpause: toggleRecPause, slow: toggleSlow, split: toggleSplit, mute: toggleMute, rec: toggleRec, mine: playMine, tr: toggleTr, list: toggleList, settings: toggleSettings, copy: copyWords, clear: clearWords, clip: fromClipboard })[b.dataset.a]?.();
      b.blur();
    });
    els.input.addEventListener('keydown', e => {
      if (e.isComposing || e.keyCode === 229) return; // Enter that ends an IME composition (229: Safari)
      if (e.key === 'Enter') { e.preventDefault(); if (!S.result) checkDictation(); else { hidePop(); next(); } } // on the last sentence: «Кінець тексту»
      else if (e.key === 'Tab') { e.preventDefault(); playCur(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (popupOpen()) hidePop(); else els.input.blur(); }
    });
    els.result.addEventListener('mousedown', e => { if (resultWordAt(e)) e.preventDefault(); }); // no selection; the field keeps the cursor
    els.result.addEventListener('click', onResultClick);
    els.paste.addEventListener('paste', e => { e.preventDefault(); useText(e.clipboardData ? e.clipboardData.getData('text/plain') : ''); });
    els.paste.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hidePaste(); }
      else if (e.key === 'Enter') { e.preventDefault(); useText(els.paste.value); }
    });
    els.mode.addEventListener('change', () => setMode(els.mode.value));
    els.voice.addEventListener('change', () => { chooseVoice(els.voice.value); playCur(); els.voice.blur(); });
    els.rate.addEventListener('input', () => { S.rate = +els.rate.value; store.set('rate', S.rate); update(); });
    els.rate.addEventListener('change', () => { playCur(); els.rate.blur(); });
    els.pause.addEventListener('input', () => { S.pause = +els.pause.value; store.set('pause', S.pause); update(); });
    els.pause.addEventListener('change', () => els.pause.blur());

    // single click on a sentence = go to it (goTo); double click = select word for translation (so wait to tell them apart)
    let clickTimer = null;
    // the sentence a click on the page goes to, or null
    const clickedSentence = e => {
      const s = e.target.closest && e.target.closest('.flr-s');
      // clipboard text isn't on the page; collapsed, a click on a sentence goes nowhere but still doesn't reach Jira
      if (!s || S.clip || !panel || panel.style.display === 'none' && !S.collapsed) return null;
      if (!(S.sentences[+s.dataset.i] || { els: [] }).els.includes(s)) return null; // left from an earlier reading
      if (e.target.closest('a,button,input,label,summary')) return null; // keep links and controls working
      return s;
    };
    const onSentenceClick = e => {
      const s = clickedSentence(e);
      if (!s || S.collapsed) return;
      clearTimeout(clickTimer);
      if (e.detail > 1) return;
      clickTimer = setTimeout(() => {
        if (panel.style.display === 'none') return; // closed or collapsed meanwhile
        if (String(window.getSelection && window.getSelection()).trim()) return; // user is selecting a word
        goTo(+s.dataset.i);
        if (dictating()) els.input.focus(); // the click took the focus out of the field
      }, 280);
    };
    document.addEventListener('click', onSentenceClick);
    // Jira opens a field's editor on a click on its read view (handled where React listens, below the document). A click
    // on a sentence being read from the issue's text stops here, before reaching Jira; the listener above then never
    // sees it, so it is handled here as on any page. Links, buttons, mentions, the rest of the page, sentences left from
    // an earlier reading and every click while the panel is closed still reach Jira.
    document.addEventListener('click', e => {
      const s = clickedSentence(e);
      if (!s) return;
      if (!e.target.closest(JIRA_ROOTS) || e.target.closest(EDITOR + ',[role=button],[data-mention-id]')) return;
      e.stopPropagation();
      onSentenceClick(e);
    }, true);

    document.addEventListener('keydown', onKey, true);
    window.addEventListener('popstate', watchPage);
    if (window.navigation) navigation.addEventListener('currententrychange', watchPage); // also History API changes
    initLayout();

    if (synth) { renderVoices(); synth.addEventListener ? synth.addEventListener('voiceschanged', renderVoices) : (synth.onvoiceschanged = renderVoices); }
  }

  // ---------- shortcuts ----------
  // The one table of shortcuts: onKey() and the hint line under the panel both come from it, the hints in this order.
  // keys: e.key in lower case, a letter with its twin on the Ukrainian layout; for one key the first row that applies runs.
  // when: whether the row applies now (always, if omitted); a key without such a row stays the page's.
  // hint: its text on the hint line, or a function that gives it (nothing: not shown).
  // folded: the row also works while the panel is collapsed, when every other key is the page's.
  const popupOpen = () => !!pop && pop.style.display !== 'none';
  let lastEsc = 0;
  const SHORTCUTS = [
    { when: dictating, hint: 'Enter перевірити · Tab повторити · Esc вийти з поля' }, // the field's own keys, see buildUI
    { keys: [' ', 'spacebar'], run: togglePlay, hint: 'Пробіл — слухати/повторити' },
    { keys: ['v', 'м'], run: reveal, when: hidesText, hint: () => dictating() ? 'V — здатися й показати текст' : 'V — показати текст' },
    { keys: ['arrowleft'], run: prev, hint: '← → — речення' },
    { keys: ['arrowright'], run: next },
    { keys: ['a', 'ф'], run: toggleAuto, hint: () => !autoOff() && 'A — авто-пауза' },
    { keys: ['r', 'к'], run: toggleRecPause, hint: () => !recPauseOff() && 'R — запис у паузі' },
    { keys: ['s', 'і'], run: toggleSlow, hint: 'S — спершу повільно' },
    { keys: ['n', 'т'], run: toggleMute, hint: () => !dictating() && 'N — без голосу' },
    { keys: ['m', 'ь'], run: toggleRec, hint: 'M — запис' },
    { keys: ['p', 'з'], run: playMine, hint: 'P — мій запис' },
    { keys: ['t', 'е'], run: toggleTr, hint: 'T — переклад речення' },
    { hint: () => silent() ? 'клік по реченню — перейти до нього' : 'клік по реченню — почати з нього' },
    { hint: 'подвійний клік / виділення — переклад слова' },
    { keys: ['l', 'д'], run: toggleList, hint: 'L — мої слова' },
    { keys: ['c', 'с'], run: fromClipboard, hint: 'C — текст з буфера' },
    { keys: ['o', 'щ'], run: toggleSettings, hint: 'O — налаштування' },
    { keys: ['h', 'р'], run: () => S.collapsed ? expand() : collapse(), folded: true, hint: 'H — згорнути' },
    { keys: ['escape'], run: () => { hidePop(); if (popWord) els.input.focus(); }, when: popupOpen, folded: true },
    { keys: ['escape'], run: toggleSettings, when: () => S.section === 'settings' },
    { keys: ['escape'], run: () => { const n = Date.now(); (n - lastEsc < 600) ? close() : stop(); lastEsc = n; } }
  ];
  const applies = row => !row.when || row.when();
  function onKey(e) {
    if (!panel || panel.style.display === 'none' && !S.collapsed) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && t.type !== 'range')) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = String(e.key).toLowerCase();
    const row = SHORTCUTS.find(r => r.keys && r.keys.includes(k) && (r.folded || !S.collapsed) && applies(r));
    if (!row) return;
    row.run();
    e.preventDefault(); e.stopPropagation();
  }
  const keysHint = () => SHORTCUTS.filter(applies).map(r => typeof r.hint === 'function' ? r.hint() : r.hint).filter(Boolean).join(' · ');

  function setMode(m) {
    S.mode = m; store.set('mode', m);
    resetSentence();
    els.mode.blur();
    stop();
    if (dictating()) { els.input.focus(); playCur(); }
  }

  function toggleAuto() {
    if (autoOff()) return;
    S.auto = !S.auto; store.set('auto', S.auto);
    if (cycle) return stop(); // «Запис у паузі» goes with it
    if (!S.auto) clearTimer();
    update();
  }

  // «Спершу повільно»: applies from the next playback
  function toggleSlow() { S.slowFirst = !S.slowFirst; store.set('slowFirst', S.slowFirst); update(); }

  // «Без голосу»: turning it on stops the sentence being spoken and an auto-pause wait. «Диктант» ignores it (the
  // setting is kept)
  function toggleMute() {
    if (dictating()) return;
    S.mute = !S.mute; store.set('mute', S.mute);
    if (S.mute && (S.speaking || S.waiting || cycle)) stop(); else update();
  }

  function renderVoices() {
    if (!els.voice) return;
    const options = voicesFor(S.lang).map(v => {
      const o = document.createElement('option');
      o.value = v.voiceURI; o.textContent = `${v.name} (${v.lang})`;
      return o;
    });
    // the same list is left alone: the page may be read again while the learner has it open
    if (options.map(o => o.value).join('\n') !== [...els.voice.options].map(o => o.value).join('\n')) els.voice.replaceChildren(...options);
    const v = voiceFor(S.lang); if (v) els.voice.value = v.voiceURI;
  }

  let shownResult = null; // the S.result the panel shows
  function update() {
    if (!panel) return;
    const n = S.sentences.length;
    els.count.textContent = n ? `Речення ${S.cur + 1} / ${n}${S.clip && !S.picked ? ' (з буфера)' : ''}` : S.seeking ? 'Шукаю текст…' : 'Текст не знайдено';
    els.modeName.textContent = ` · «${MODES[S.mode].label}»`; // the mode select is hidden in «Налаштування»
    const note = [S.warning, S.note].filter(Boolean).join(' · ');
    els.note.style.display = note ? '' : 'none';
    els.note.textContent = note;
    els.text.style.display = dictating() && n ? 'none' : '';
    els.dict.style.display = dictating() && n ? '' : 'none';
    els.result.style.display = els.orig.style.display = S.result ? '' : 'none';
    if (shownResult !== S.result) { // only a new result: an update() in the middle of a click must not replace the word under it
      shownResult = S.result;
      els.result.innerHTML = resultHTML(S.result || []);
    }
    els.orig.textContent = S.result ? S.sentences[S.cur].text : '';
    els.input.readOnly = !!S.result; // the next Enter moves on
    els.text.textContent = n ? (textHidden() ? '🙈 Текст приховано' : S.sentences[S.cur].text) : S.seeking ? '' : 'Скопіюй текст (Ctrl+C) і натисни «З буфера» (C).';
    els.state.textContent = S.recording ? (cycle ? '● повторюй — йде запис…' : '● йде запис…')
      : cycle && mic ? '🎙 вмикаю мікрофон…'
      : S.speaking || cycle && S.waiting ? '🔊 слухай' // the recording has ended: the sentence comes again
      : S.waiting ? '🗣 твоя черга — повторюй' : S.mine ? '🔊 твій запис' : (n ? '⏸ повтори речення, потім → або Пробіл' : '');
    els.reveal.style.display = hidesText() ? '' : 'none';
    els.reveal.disabled = !textHidden();
    els.keys.textContent = keysHint();
    if (playing()) setLabel(els.play, '■', 'Стоп'); else setLabel(els.play, '▶', 'Слухати');
    els.auto.classList.toggle('flr-on', S.auto && !autoOff());
    els.auto.disabled = autoOff();
    els.recPause.classList.toggle('flr-on', S.recPause && !recPauseOff());
    els.recPause.disabled = recPauseOff();
    els.slow.classList.toggle('flr-on', S.slowFirst);
    els.split.classList.toggle('flr-on', S.split);
    els.split.setAttribute('aria-checked', S.split);
    els.mute.classList.toggle('flr-on', silent());
    els.mute.disabled = dictating();
    els.rec.classList.toggle('flr-rec', S.recording);
    if (S.recording) setLabel(els.rec, '■', 'Стоп запис'); else setLabel(els.rec, '🎙', 'Записати себе');
    els.mine.disabled = !S.recUrl && !S.recording;
    els.rateV.textContent = S.rate.toFixed(2) + '×';
    els.pauseV.textContent = S.pause + '×';
    els.trBtn.classList.toggle('flr-on', S.showTr);
    const intoEn = targetOf(S.lang) === 'en';
    setLabel(els.trBtn, intoEn ? '🇬🇧' : '🇺🇦', 'Переклад');
    els.trBtn.title = `Показувати переклад речення ${intoEn ? 'англійською' : 'українською'} (T)`;
    els.settings.style.display = S.section === 'settings' ? '' : 'none';
    els.settingsBtn.classList.toggle('flr-on', S.section === 'settings');
    renderList();
    updateSentenceTr();
    applyLayout();
    const shown = panel.style.display !== 'none', blur = hidesText() && shown;
    S.sentences.forEach((s, i) => s.els.forEach(el => {
      el.classList.toggle('flr-cur', shown && i === S.cur); // closed or collapsed (a word saved meanwhile): nothing
      el.classList.toggle('flr-blur', blur && (i !== S.cur || textHidden()));
    }));
    const el = n && S.sentences[S.cur].els[0];
    const scrollOnce = S.follow; S.follow = false;
    if (el && shown && (S.speaking || S.waiting || scrollOnce)) {
      // keep it in the part of the window the panel leaves free: above the panel, or under it when it was moved up
      const r = el.getBoundingClientRect(), pr = panel.getBoundingClientRect(), vh = window.innerHeight;
      const under = S.layout && vh - pr.bottom > pr.top;
      const lo = under ? pr.bottom + 30 : 60, hi = under ? vh - 30 : S.layout ? pr.top - 30 : vh - panel.offsetHeight - 30;
      if (r.top < lo || r.bottom > hi) window.scrollBy({ top: r.top - (under ? lo + (vh - lo) * 0.3 : vh * 0.3), behavior: 'smooth' });
    }
  }

  // the bookmarklet and the userscript's button, hotkey and menu: a new selection is read, whatever is being read now
  function open() { show(true); }
  // the chip and H: back to the same sentence. A phrase selected while collapsed was selected to be translated
  function expand() { hidePop(); show(false); }
  function show(useSelection) {
    if (!panel) buildUI();
    const sel = useSelection ? selectionToRead() : '', picked = !!sel && sel !== seenSelection;
    if (picked) hidePop(); // the selection's translation
    if (picked || !S.sentences.length || pageChanged() || (S.sentences[0].els[0] && !S.sentences[0].els[0].isConnected)) reload(useSelection);
    if (pageObserver) pageObserver.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['lang'] });
    if (S.section === 'settings') S.section = null; // «Налаштування» isn't saved: the panel always opens compact
    S.collapsed = false; mini.style.display = 'none';
    const opening = panel.style.display === 'none';
    panel.style.display = '';
    document.documentElement.classList.add('flr-reading'); // sentences look clickable only while they are
    if (launch) launch.style.display = 'none';
    if (dictating()) resetSentence(); // «Диктант» starts over with an empty field
    update();
    // the shortcuts work at once, even if a text field or an iframe of the page had the focus. After reload(): it reads
    // the text selected in that field. Only on opening or for a new selection: a field clicked later gets its keys.
    if (opening || picked) panel.focus({ preventScroll: true });
    if (dictating()) els.input.focus(); // after update(): the field must be shown to take focus
  }

  function close() {
    if (pageObserver) pageObserver.disconnect();
    clearTimeout(rescanTimer); rescanTimer = 0;
    stop();
    hidePop();
    hidePaste();
    if (panel) panel.style.display = 'none';
    S.collapsed = false; if (mini) mini.style.display = 'none';
    document.documentElement.classList.remove('flr-reading');
    unhighlight();
    if (launch) launch.style.display = '';
  }

  // ▁ / H: the panel folds into a chip, and only word translation (and saving words) works until it is expanded
  // (the chip or H: expand(); the bookmarklet again: open()). Like close() it stops everything, and the page isn't
  // followed meanwhile: show() reads a new page's text then.
  function collapse() {
    if (!panel || panel.style.display === 'none') return;
    close();
    S.collapsed = true;
    mini.style.display = '';
    if (launch) launch.style.display = 'none';
  }

  // ---------- panel size and place ----------
  // S.layout = {x, bottom, w, h}: the panel's left edge, its bottom edge's distance from the window's bottom, its width and
  // the height of its sentence area; null = the default (CSS) layout. Sections add their height on top of `h`, so the
  // panel grows upwards from its bottom edge. What is shown is fitted into the window; S.layout keeps what was chosen.
  const MIN_W = 340, MIN_H = 180, MIN_TH = 44; // the smallest panel; the sentence area keeps at least two lines
  const clamp = (v, lo, hi) =>Math.min(hi, Math.max(lo, v)); // `hi` wins: the window is the hard limit
  function viewport() {
    const d = document.documentElement, quirks = document.compatMode === 'BackCompat';
    return { w: quirks ? innerWidth : d.clientWidth, h: quirks ? innerHeight : d.clientHeight };
  }
  function applyLayout() {
    if (!panel) return;
    const L = S.layout;
    panel.classList.toggle('flr-sized', !!L);
    if (!L) { ['left', 'bottom', 'width'].forEach(p => { panel.style[p] = ''; }); panel.style.removeProperty('--flr-th'); return; }
    const vp = viewport(), w = Math.min(L.w, vp.w);
    panel.style.width = w + 'px';
    panel.style.left = clamp(L.x, 0, vp.w - w) + 'px';
    panel.style.setProperty('--flr-th', L.h + 'px');
    if (panel.style.display === 'none') return; // fitted when it opens: a hidden panel has no height
    // at least MIN_H tall also once a section closes (the minimum was set with it open); taller than the window: less text
    const rest = restHeight(), h = Math.min(Math.max(L.h, MIN_H - rest), Math.max(MIN_TH, vp.h - rest));
    panel.style.setProperty('--flr-th', h + 'px');
    const b = clamp(vp.h - L.bottom, Math.min(h + rest, vp.h), vp.h); // its top would leave the window: shifted down
    panel.style.bottom = (vp.h - b) + 'px';
  }
  // a drag by a handle (`data-h` of .flr-h: n, s, e, w, ne, nw, se, sw) or by the top row ('top')
  function startDrag(e, handle) {
    const r = panel.getBoundingClientRect();
    const base = { x: r.left, w: r.width, b: r.bottom, top: r.top, h: sentenceArea().getBoundingClientRect().height, chosen: S.layout };
    const sx = e.clientX, sy = e.clientY;
    let moved = false;
    const onMove = ev => {
      if (ev.pointerId !== e.pointerId) return;
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (!moved) {
        if (Math.abs(dx) + Math.abs(dy) < 3) return; // a click or a double-click isn't a drag
        moved = true;
        // from now on the panel gets the pointer even over the page's iframes. Not earlier: while the pointer is
        // captured, a click and a double-click go to the panel instead of the top row.
        try { panel.setPointerCapture(e.pointerId); } catch (err) {}
      }
      dragLayout(handle, base, dx, dy);
    };
    const onEnd = ev => {
      if (ev.pointerId !== e.pointerId) return;
      if (moved) store.set('layout', S.layout);
      document.removeEventListener('pointermove', onMove, true);
      ['pointerup', 'pointercancel'].forEach(t => document.removeEventListener(t, onEnd, true));
    };
    document.addEventListener('pointermove', onMove, true);
    ['pointerup', 'pointercancel'].forEach(t => document.addEventListener(t, onEnd, true));
  }
  // `base` is the panel as it was shown when the drag started; the sides the handle doesn't name stay where they were
  function dragLayout(handle, base, dx, dy) {
    const vp = viewport(), has = side => handle !== 'top' && handle.includes(side);
    const right = base.x + base.w;
    let x = base.x, w = base.w;
    if (handle === 'top') x = clamp(base.x + dx, 0, vp.w - w);
    if (has('e')) w = clamp(base.w + dx, MIN_W, vp.w - base.x);
    if (has('w')) { w = clamp(base.w - dx, MIN_W, right); x = right - w; }
    S.layout = { x, bottom: vp.h - base.b, w, h: base.h };
    applyLayout(); // the width first: it decides how the buttons wrap, so how tall the rest of the panel is
    const rest = restHeight(), minH = Math.max(MIN_TH, MIN_H - rest);
    let b = base.b, h = base.h;
    if (handle === 'top') b = clamp(base.b + dy, Math.min(h + rest, vp.h), vp.h);
    if (has('s')) { h = clamp(base.h + dy, minH, vp.h - base.top - rest); b = base.top + h + rest; }
    if (has('n')) h = clamp(base.h - dy, minH, base.b - rest);
    // a move keeps the chosen size: the panel may be shown smaller only because the window is small now
    const kept = handle === 'top' && base.chosen;
    S.layout = { x, bottom: vp.h - b, w: kept ? kept.w : w, h: kept ? kept.h : Math.max(0, h) };
    applyLayout();
  }
  // the panel's height without its sentence area: the rows, the hint line and whatever sections are open
  const restHeight = () => panel.getBoundingClientRect().height - sentenceArea().getBoundingClientRect().height;
  // the block that shows the sentence: the text, or in «Диктант» the checked words and the original
  function sentenceArea() { return dictating() && S.sentences.length ? els.check : els.text; }
  // a drag starts on a resize handle or on the top row (not on ✕); it must not select page text
  const handleAt = e => {
    if (e.button !== 0 || !e.target.closest) return null;
    const hd = e.target.closest('.flr-h');
    if (hd) return hd.dataset.h;
    return e.target.closest('.flr-top') && !e.target.closest('button') ? 'top' : null;
  };
  function initLayout() {
    panel.addEventListener('pointerdown', e => { const hd = handleAt(e); if (hd) startDrag(e, hd); });
    panel.addEventListener('mousedown', e => { if (handleAt(e)) e.preventDefault(); });
    // a double-click on the top row: back to the default size and place, and nothing remembered for the site
    panel.querySelector('.flr-top').addEventListener('dblclick', e => {
      if (e.target.closest('button')) return;
      S.layout = null; store.del('layout'); applyLayout();
    });
    window.addEventListener('resize', applyLayout);
    if (window.ResizeObserver) { // content that changes on its own (a translation arriving) may push the top out
      let frame = 0;
      new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(applyLayout); }).observe(panel);
    }
    applyLayout();
  }

  function ensureStyle() {
    if (document.getElementById('flr-style')) return;
    const st = h('style', { id: 'flr-style' }); st.textContent = CSS; (document.head || document.documentElement).appendChild(st);
  }
  function addLauncher() {
    ensureStyle();
    launch = h('button', { id: 'flr-launch', title: 'Слухати історію по реченнях' }, '🎧 Shadow Reader');
    launch.addEventListener('click', open);
    document.body.appendChild(launch);
  }

  window.__flr = { version: VERSION, open, close, splitSentences, translate, _state: S };
  initTranslator();

  if (true) {
    // userscript: a button on Fabulang stories; on any other site — Alt+Shift+L or the Tampermonkey menu
    if (IS_FABULANG && /\/stories\//.test(location.pathname)) addLauncher();
    document.addEventListener('keydown', e => {
      if (e.altKey && e.shiftKey && !e.metaKey && !e.ctrlKey && e.code === 'KeyL') { e.preventDefault(); open(); }
    }, true);
    if (typeof GM_registerMenuCommand === 'function') GM_registerMenuCommand('🎧 Shadow Reader (Alt+Shift+L)', open);
  } else open();
})();
