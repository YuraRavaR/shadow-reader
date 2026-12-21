// ==UserScript==
// @name         PROTOTYPE: pronunciation check (Shadow Reader #65)
// @namespace    https://github.com/YuraRavaR/shadow-reader/prototype/pronunciation-check
// @version      0.0.1
// @description  Throwaway: can Chrome's speech recognition tell which words were mispronounced? Fabulang stories only.
// @match        https://www.fabulang.com/*/*/stories/*
// @match        https://fabulang.com/*/*/stories/*
// @noframes
// @grant        none
// @run-at       document-idle
// ==/UserScript==
/*
 * PROTOTYPE for https://github.com/YuraRavaR/shadow-reader/issues/65, to be thrown away. See README.md next to it.
 * Works installed as a userscript or pasted into the DevTools console, with or without Shadow Reader on the page.
 */
(function () {
  'use strict';
  if (!/^(www\.)?fabulang\.com$/.test(location.hostname) || !/\/stories\/./.test(location.pathname)) {
    alert('Прототип перевірки вимови працює лише на сторінці історії Fabulang: https://www.fabulang.com/en/en/stories/…');
    return;
  }
  const ID = 'flr-proto65';
  const already = document.getElementById(ID);
  if (already) { already.style.display = ''; return; }

  const pageLang = () => (/^\/[a-z]{2}\/([a-z]{2})\//.exec(location.pathname) || [])[1] || 'en';

  // ===== copied as it is from src/shadow-reader.js (934212c): splitting into sentences =====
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

  // ===== copied as it is from src/shadow-reader.js (934212c): the comparison of «Диктант» =====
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
  // ===== end of the copied code =====

  // ---------- the story: its paragraphs between the title and the quiz ----------
  function readStory() {
    const follows = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    const h1 = document.querySelector('h1');
    const quiz = Array.from(document.querySelectorAll('h2,h3')).find(h => /quiz/i.test(h.textContent));
    const links = p => Array.from(p.querySelectorAll('a')).reduce((n, a) => n + a.textContent.trim().length, 0) / (p.textContent.trim().length || 1);
    return Array.from(document.querySelectorAll('p')).filter(p =>
      (!h1 || follows(h1, p)) && (!quiz || follows(p, quiz)) && p.getClientRects().length && links(p) <= 0.6 &&
      !p.closest('nav,aside,form,header,footer,[hidden],[aria-hidden=true]')
    ).flatMap(p => splitSentences(p.textContent));
  }

  // ---------- what is kept: {agreed, lang, attempts: [{id, sentence, kind, word, recognised, confidence, alternatives}]} ----------
  // kind: 'normal' | 'mistake'; word: the index in words(sentence) of the word to mispronounce, null in a normal reading
  const KEY = 'flr-proto65', WANTED = 10;
  function load() {
    let v = null;
    try { v = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    return { agreed: false, lang: 'en-US', attempts: [], ...v };
  }
  // reads again before writing, so that another tab's attempts aren't lost
  function save(change) {
    const data = load();
    change(data);
    try { localStorage.setItem(KEY, JSON.stringify(data)); return true; }
    catch (e) { ui.message = 'Не вдалося зберегти: сховище сайту недоступне або повне.'; return false; }
  }

  // ---------- judging an attempt ----------
  // the marks of every word of the sentence, in order (an extra word isn't one of them)
  const sentenceMarks = result => result.filter(r => r.kind !== 'extra');
  function judge(a) {
    const result = compareWords(a.recognised, a.sentence);
    const flags = result.filter(r => r.kind !== 'ok');
    const chosen = a.kind === 'mistake' ? sentenceMarks(result)[a.word] : null;
    return { result, flags, chosen, hit: a.kind === 'mistake' ? chosen.kind !== 'ok' : flags.length > 0 };
  }
  // "the (2)": which one is meant when the sentence has the word more than once
  function wordLabel(sentence, index) {
    const all = words(sentence), same = all.filter(w => w.key === all[index].key);
    return all[index].shown + (same.length > 1 ? ` (${same.indexOf(all[index]) + 1})` : '');
  }
  const confidence = c => typeof c === 'number' ? c.toFixed(2) : '—';

  // ---------- the table for the issue ----------
  function markdown() {
    const cell = t => String(t).replace(/[\\|*_`<>\[\]~]/g, '\\$&').replace(/\s+/g, ' ');
    const flag = r => cell(r.kind === 'typo' ? `${r.fix} → ${r.word}` : r.kind === 'missing' ? `${r.word} (missing)` : `+${r.word}`);
    const rows = load().attempts.map((a, i) => {
      const { flags, chosen } = judge(a);
      return [i + 1, cell(a.sentence), a.kind === 'mistake' ? 'with a mistake' : 'normal',
        a.kind === 'mistake' ? cell(wordLabel(a.sentence, a.word)) : '—', cell(a.recognised),
        flags.map(r => r === chosen ? `**${flag(r)}**` : flag(r)).join(', ') || '—', confidence(a.confidence)];
    });
    return [['#', 'Sentence', 'Kind', 'Chosen word', 'Recognised', 'Flagged words', 'Confidence'], Array(7).fill('---'), ...rows]
      .map(r => `| ${r.join(' | ')} |`).join('\n') + '\n';
  }

  // ---------- one attempt ----------
  const ui = { sentences: readStory(), at: 0, sentence: '', kind: null, word: null, repeats: null, shown: null, message: '', table: '' };
  ui.sentence = ui.sentences[0] || '';
  let listening = null; // {rec, end(message)} while Chrome listens

  const ERRORS = {
    'no-speech': 'Нічого не почуто. Перевір мікрофон і прочитай ще раз.',
    'audio-capture': 'Мікрофон не знайдено або він зайнятий.',
    'not-allowed': 'Немає доступу до мікрофона. Дозволь його для цього сайту: значок ліворуч від адреси → «Мікрофон».',
    'service-not-allowed': 'Chrome не дозволяє розпізнавання мовлення на цій сторінці.',
    'network': 'Немає зв’язку із сервісом розпізнавання. Перевір інтернет.',
    'aborted': 'Спробу перервано.',
    'language-not-supported': 'Chrome не розпізнає цю мову.'
  };
  const notCounted = m => m + ' Спробу не зараховано.';

  function start() {
    const Recognition = window.webkitSpeechRecognition;
    if (listening || !load().agreed || !ui.kind || ui.kind === 'mistake' && ui.word === null) return;
    ui.shown = null; ui.message = '';
    if (!Recognition) { ui.message = 'Цей браузер не має розпізнавання мовлення. Потрібен Chrome на компʼютері.'; return render(); }
    if (window.speechSynthesis && speechSynthesis.speaking) { ui.message = 'Зараз звучить голос (Shadow Reader?). Зупини його, бо мікрофон почує і його.'; return render(); }
    const attempt = { sentence: ui.sentence, kind: ui.kind, word: ui.word }, repeats = ui.repeats;
    const rec = new Recognition();
    rec.lang = pageLang() === 'en' ? load().lang : pageLang();
    rec.continuous = false;
    rec.interimResults = false;
    rec.maxAlternatives = 5;
    // the first event that settles the attempt counts; later ones are ignored
    const me = listening = { rec, end(message) { if (listening !== me) return; listening = null; ui.message = message; render(); } };
    rec.onresult = e => {
      if (listening !== me) return;
      const heard = Array.from(e.results[0], r => ({ text: r.transcript.trim(), confidence: r.confidence }));
      if (!heard[0] || !heard[0].text) return me.end(notCounted(ERRORS['no-speech']));
      Object.assign(attempt, { recognised: heard[0].text, confidence: heard[0].confidence, alternatives: heard.slice(1) });
      attempt.id = repeats || Date.now();
      listening = null;
      save(data => {
        const i = data.attempts.findIndex(a => a.id === repeats);
        if (i >= 0) data.attempts[i] = attempt; else data.attempts.push(attempt);
      });
      ui.shown = attempt; ui.kind = null; ui.word = null; ui.repeats = null; ui.table = '';
      render();
    };
    rec.onnomatch = () => me.end(notCounted('Мовлення не розпізнано.'));
    rec.onerror = e => me.end(notCounted(ERRORS[e.error] || `Помилка розпізнавання: ${e.error}.`));
    rec.onend = () => me.end(notCounted(ERRORS['no-speech']));
    try { rec.start(); } catch (e) { return me.end(notCounted('Не вдалося почати: ' + e.message + '.')); }
    render();
  }
  function cancel() {
    if (!listening) return;
    const { rec, end } = listening;
    end(notCounted(ERRORS.aborted));
    rec.abort();
  }

  function choose(sentence) { Object.assign(ui, { sentence, kind: null, word: null, repeats: null, shown: null, message: '' }); }
  function go(step) {
    ui.at = Math.min(Math.max(ui.at + step, 0), ui.sentences.length - 1);
    choose(ui.sentences[ui.at] || '');
  }
  async function copy() {
    const table = markdown();
    try { await navigator.clipboard.writeText(table); ui.message = 'Таблицю скопійовано. Встав її в коментар до #65.'; ui.table = ''; }
    catch (e) { ui.message = 'Буфер недоступний. Скопіюй таблицю з поля вручну.'; ui.table = table; }
    render();
    const field = panel.querySelector('textarea');
    if (field) { field.focus(); field.select(); }
  }

  const ACTIONS = {
    agree() { save(d => { d.agreed = true; }); },
    prev() { go(-1); },
    next() { go(1); },
    normal() { Object.assign(ui, { kind: 'normal', word: null, shown: null, message: '' }); },
    mistake() { Object.assign(ui, { kind: 'mistake', word: null, shown: null, message: '' }); },
    word(n) { ui.word = n; },
    start, cancel, copy,
    repeat(id) {
      const a = load().attempts.find(x => x.id === id);
      if (!a) return;
      choose(a.sentence);
      if (ui.sentences.includes(a.sentence)) ui.at = ui.sentences.indexOf(a.sentence);
      Object.assign(ui, { kind: a.kind, word: a.word, repeats: id });
    },
    'no-repeat'() { go(0); },
    remove(id) {
      if (!confirm('Видалити цю спробу?')) return;
      save(d => { d.attempts = d.attempts.filter(a => a.id !== id); });
      if (ui.repeats === id || ui.shown && ui.shown.id === id) go(0);
      ui.table = '';
    },
    close() { cancel(); panel.style.display = 'none'; }
  };

  // ---------- the panel ----------
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const button = (action, label, { off, on, arg, cls } = {}) =>
    `<button type="button" data-do="${action}"${arg === undefined ? '' : ` data-arg="${arg}"`} class="${on ? 'on ' : ''}${cls || ''}"${on === undefined ? '' : ` aria-pressed="${on}"`}${off ? ' disabled' : ''}>${label}</button>`;
  // ok: plain; typo: the heard word struck through, then the right one; missing: in brackets; extra: with a plus. The chosen word is underlined.
  function comparison({ result, chosen }) {
    return result.map(r => `<span class="${r.kind}${r === chosen ? ' chosen' : ''}">` + (r.kind === 'typo'
      ? `<s>${esc(r.word)}</s> <b>${esc(r.fix)}</b>` : r.kind === 'missing' ? `[${esc(r.word)}]` : r.kind === 'extra' ? '+' + esc(r.word) : esc(r.word)) + '</span>').join(' ');
  }
  const verdictOf = (a, j) => a.kind === 'mistake'
    ? `Слово «${esc(wordLabel(a.sentence, a.word))}» ${j.hit ? 'позначено' : 'не позначено'}.`
    : j.hit ? 'У звичайному читанні щось позначено.' : 'Нічого не позначено.';

  function render() {
    const { agreed, lang, attempts } = load(), busy = !!listening;
    const judged = attempts.map(a => ({ a, j: judge(a) }));
    const of = kind => judged.filter(x => x.a.kind === kind), hits = kind => of(kind).filter(x => x.j.hit).length;
    const full = kind => of(kind).length >= WANTED;
    const focused = panel.contains(document.activeElement) && document.activeElement.dataset;
    const number = attempts.findIndex(a => a.id === ui.repeats) + 1;

    let html = `<div class="top"><b>Прототип: перевірка вимови</b>${button('close', '✕', { cls: 'x' })}</div>`;
    if (!agreed) {
      html += `<div class="note">Chrome надсилає твій голос у Google, щоб розпізнати мовлення. Запис починається лише після кнопки «Читати» і триває одну спробу.</div>
        <div class="row">${button('agree', 'Погоджуюсь', { cls: 'main' })}</div>`;
    } else if (!ui.sentence) {
      html += '<div class="note">На сторінці не знайдено тексту історії.</div>';
    } else {
      html += `<div class="row">${button('prev', '←', { off: busy || ui.at === 0 })}<span>${ui.repeats ? `Повтор спроби ${number}` : ui.sentence === ui.sentences[ui.at] ? `Речення ${ui.at + 1} з ${ui.sentences.length}` : 'Речення з іншої історії'}</span>${button('next', '→', { off: busy || ui.at >= ui.sentences.length - 1 })}
        ${ui.repeats ? button('no-repeat', 'Не повторювати', { off: busy }) : ''}
        ${pageLang() === 'en' ? `<select aria-label="Вимова"${busy ? ' disabled' : ''}>${['en-US', 'en-GB'].map(l => `<option${l === lang ? ' selected' : ''}>${l}</option>`).join('')}</select>` : esc(pageLang())}</div>
        <div class="sentence">${esc(ui.sentence)}</div>
        <div class="row">1. Як читатимеш? ${button('normal', 'Звичайно', { on: ui.kind === 'normal', off: busy || !!ui.repeats || full('normal') })}${button('mistake', 'З помилкою', { on: ui.kind === 'mistake', off: busy || !!ui.repeats || full('mistake') })}</div>`;
      if (ui.kind === 'mistake') html += `<div class="row words">2. Яке слово вимовиш неправильно? ${words(ui.sentence).map((w, i) => button('word', esc(w.shown), { on: ui.word === i, arg: i, off: busy })).join('')}</div>`;
      html += `<div class="row">${busy ? `<b class="live">● Слухаю… читай речення</b>${button('cancel', 'Скасувати')}`
        : button('start', '🎤 Читати', { cls: 'main', off: !ui.kind || ui.kind === 'mistake' && ui.word === null })}<small>Голос іде в Google</small></div>`;
    }
    html += `<div class="message" role="status">${esc(ui.message)}</div>`;
    if (ui.shown) {
      const a = ui.shown, j = judge(a);
      html += `<div class="result"><div>Розпізнано: <b class="heard">${esc(a.recognised)}</b></div><div>Впевненість: <b>${confidence(a.confidence)}</b></div>
        <div class="compare">${comparison(j)}</div><div>${verdictOf(a, j)}</div>
        ${j.flags.length ? '<small><s>почуте</s> <b>правильне</b> · [не почуте] · +зайве</small><br>' : ''}
        ${a.alternatives.length ? `<small>Інші варіанти (не враховуються): ${a.alternatives.map(x => `${esc(x.text)} (${confidence(x.confidence)})`).join('; ')}</small>` : ''}</div>`;
    }
    html += `<div class="totals"><div>Звичайні: зроблено ${of('normal').length} з ${WANTED}, щось позначено у <b>${hits('normal')}</b></div>
      <div>З помилкою: зроблено ${of('mistake').length} з ${WANTED}, потрібне слово позначено у <b>${hits('mistake')}</b></div></div>`;
    if (attempts.length) {
      html += `<div class="row">${button('copy', 'Копіювати таблицю', { off: busy })}</div>`;
      if (ui.table) html += `<textarea readonly rows="5" aria-label="Таблиця">${esc(ui.table)}</textarea>`;
      html += judged.map(({ a, j }, i) => `<div class="attempt"><div>${i + 1}. ${a.kind === 'mistake' ? 'З помилкою' : 'Звичайно'} · ${confidence(a.confidence)} · ${verdictOf(a, j)}</div>
        <div class="compare">${comparison(j)}</div>${button('repeat', 'Повторити', { arg: a.id, off: busy })}${button('remove', 'Видалити', { arg: a.id, off: busy })}</div>`).join('');
    }
    const scroll = panel.scrollTop;
    panel.innerHTML = html;
    panel.scrollTop = scroll;
    // the pressed button was drawn anew: keep the keyboard focus on it
    if (focused && focused.do) {
      const same = Array.from(panel.querySelectorAll('button')).find(b => b.dataset.do === focused.do && b.dataset.arg === focused.arg);
      if (same) same.focus();
    }
  }

  const style = document.createElement('style');
  style.textContent = `
  #${ID}{position:fixed;top:14px;right:14px;z-index:2147483647;width:min(440px,calc(100vw - 28px));max-height:calc(100vh - 28px);overflow:auto;box-sizing:border-box;
    padding:12px 14px;border:2px dashed #b45309;border-radius:12px;background:#fff;color:#1d1f23;font:14px/1.45 system-ui,sans-serif;text-align:left;box-shadow:0 8px 30px rgba(0,0,0,.25)}
  #${ID} .top,#${ID} .row{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:0 0 8px}
  #${ID} .top{justify-content:space-between}
  #${ID} button,#${ID} select{all:revert;font:inherit;padding:3px 9px;border:1px solid #8a8f98;border-radius:7px;background:#f4f5f7;color:#1d1f23;cursor:pointer}
  #${ID} button.on{background:#1d4ed8;border-color:#1d4ed8;color:#fff}
  #${ID} button.main{background:#166534;border-color:#166534;color:#fff}
  #${ID} button:disabled{opacity:.45;cursor:default}
  #${ID} button:focus-visible{outline:3px solid #f59e0b}
  #${ID} .sentence{margin:0 0 10px;font-size:18px;line-height:1.4}
  #${ID} .message{color:#9a3412;font-weight:600}
  #${ID} .message:not(:empty),#${ID} .note{margin:0 0 8px}
  #${ID} .live{color:#b91c1c}
  #${ID} .result{margin:0 0 8px;padding:8px 10px;border-radius:8px;background:#f1f5f9}
  #${ID} .totals{margin:0 0 8px;padding-top:8px;border-top:1px solid #d5d8dd}
  #${ID} .attempt{padding:6px 0;border-top:1px solid #d5d8dd}
  #${ID} .attempt button{font-size:12px;margin:4px 6px 0 0}
  #${ID} .typo,#${ID} .missing,#${ID} .extra{color:#b91c1c;font-weight:600}
  #${ID} .typo b{color:#166534}
  #${ID} .chosen{text-decoration:underline;text-underline-offset:3px}
  #${ID} textarea{width:100%;box-sizing:border-box;font:12px monospace}`;
  const panel = document.createElement('div');
  panel.id = ID;
  panel.addEventListener('click', e => {
    const b = e.target.closest('button[data-do]');
    if (!b) return;
    ACTIONS[b.dataset.do](b.dataset.arg === undefined ? undefined : +b.dataset.arg);
    render();
  });
  panel.addEventListener('change', e => { if (e.target.tagName === 'SELECT') { const lang = e.target.value; save(d => { d.lang = lang; }); render(); } });
  // a key pressed on this panel's buttons isn't a Shadow Reader shortcut (Space would start its voice)
  window.addEventListener('keydown', e => { if (panel.contains(e.target)) e.stopPropagation(); }, true);
  document.head.appendChild(style);
  document.body.appendChild(panel);
  render();
})();
