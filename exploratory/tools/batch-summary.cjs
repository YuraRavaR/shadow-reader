// One line per site from the JSON files batch.cjs wrote, for writing the report.
//   node exploratory/tools/batch-summary.cjs exploratory/tools/sites-2026-11-30.json [--md]
// Columns: bookmarklet (CSP header / in-page probe), sentences, wrapped share of the main text, missed/extra,
// splitting suspects, playback, translation, «Без тексту», layout, panel CSS, errors.
const fs = require('fs');
const path = require('path');
const OUT = path.join(__dirname, '..', '.out');
const [sitesFile, flag] = process.argv.slice(2);
const SUFFIX = process.env.CONSENT_FIRST ? '.consent-first' : '';
const sites = JSON.parse(fs.readFileSync(sitesFile, 'utf8'));

const yes = b => (b ? '✓' : '✗');
const rows = sites.map(s => {
  const f = path.join(OUT, s.id + SUFFIX + '.json');
  if (!fs.existsSync(f)) return { id: s.id, missing: true };
  const r = JSON.parse(fs.readFileSync(f, 'utf8'));
  const t = r.text || {}, sp = r.split || {};
  const curText = i => (r.split && r.split.first && r.split.first[i]) || '';
  const voiceOk = u => u && u.start && u.voice && (/fabulang/.test(s.url) || !r.before.lang || u.lang.slice(0, 2).toLowerCase() === (r.before.lang || 'en').slice(0, 2).toLowerCase());
  return {
    id: s.id, kind: s.kind, status: r.status, title: (r.title || '').slice(0, 50), lang: r.before && r.before.lang,
    bm: r.csp ? `${yes(r.csp.bookmarklet.allowed)}${r.cspProbe ? '/' + (r.cspProbe.githubIo || '').slice(0, 7) : ''}` : '-',
    jsd: r.csp ? `${yes(r.csp.jsdelivr.allowed)}${r.cspProbe ? '/' + (r.cspProbe.jsdelivr || '').slice(0, 7) : ''}` : '-',
    tt: r.csp && r.csp.trustedTypes, connect: r.csp ? yes(r.csp.translate.allowed) + yes(r.csp.mymemory.allowed) : '-',
    loaded: r.app && r.app.loaded, inject: r.injectError, n: t.n,
    share: t.chars && r.before.main ? Math.round(100 * t.inMain / r.before.main.chars) + '% of ' + r.before.main.tag.slice(0, 30) + ' (' + r.before.main.chars + ')' : (t.chars ? t.chars + ' ch, no main' : ''),
    outside: t.outside && t.outside.n, missed: t.missed && t.missed.n, h1: t.h1 && (t.h1.wrapped ? 'h1✓' : 'h1✗'),
    caps: t.figcaptions && `${t.figcaptions.wrapped}/${t.figcaptions.all}`,
    extra: t.extra ? Object.entries(t.extra).map(([k, v]) => k + ':' + v.n).join(' ') : '',
    split: sp.short ? ['short', 'lower', 'footnote', 'abbr', 'ordinal', 'glued', 'long', 'noTerminal'].filter(k => sp[k].n).map(k => k + ':' + sp[k].n).join(' ') : '',
    spaceBeforeConsent: r.spaceBeforeConsent && (r.spaceBeforeConsent.utt ? '✓' : '✗ ' + r.spaceBeforeConsent.active),
    consent: r.consent && (r.consent.clicked ? r.consent.clicked + ' @' + r.consent.frame.slice(0, 40) : 'NOT dismissed: ' + JSON.stringify(r.consent.seen).slice(0, 160)),
    // Space plays the current sentence (saved position, usually 1) with a voice for the page's language
    space: r.space && `${yes(r.space.utt[0] && r.space.utt[0].start && (r.space.from >= 5 || r.space.utt[0].text === curText(r.space.from)))}${yes(voiceOk(r.space.utt[0]))} ${r.space.utt[0] ? r.space.utt[0].voice + ' ' + r.space.utt[0].lang : 'no utterance'}`,
    arrow: r.arrow && yes(r.arrow.st.cur === r.space.st.cur + 1 && r.arrow.utt && r.arrow.url),
    click: r.click ? yes(r.click.st.cur === r.click.target && r.click.utt && r.click.url) + (r.click.url ? '' : ' NAV') : 'no target',
    hl: ['space', 'arrow', 'click', 'scrollTo'].map(k => r[k] && r[k].hl).filter(Boolean).map(h => h.noEl ? 'noEl' : (!h.inView ? 'off' : h.underPanel ? 'panel' : h.coveredBy ? 'cov:' + h.coveredBy.slice(0, 25) : 'ok')).join(','),
    tr: r.translate ? (r.translate.shown ? `${r.translate.word}→${r.translate.body.slice(0, 30)}${r.translate.inViewport ? '' : ' (out of view)'}` : 'popup not shown') : 'no word',
    noText: r.noText && `${r.noText.blurred}/${r.noText.spans} ${yes(r.noText.curOutlined)}`,
    layout: r.after && r.before ? `doc ${r.after.docH - r.before.docH >= 0 ? '+' : ''}${r.after.docH - r.before.docH}, main ${r.before.main ? (r.after.mainH - r.before.main.h) : '-'}` : '',
    bars: r.overlaysAfter ? r.overlaysAfter.bars.filter(b => b.where !== 'middle').map(b => b.where + ' ' + b.h + 'px').join(', ') : '',
    covered: r.overlaysBefore && r.overlaysBefore.panelCovered.length ? r.overlaysBefore.panelCovered.join(',') : '',
    css: r.app && r.app.panelCss ? `w${r.app.panelCss.labelWeight} ${r.app.panelCss.labelSize} btn${r.app.panelCss.btnH} p${r.app.panelCss.panelH}` : '',
    errs: (r.errors || []).length + (r.appErrs || []).length, err: r.error,
  };
});
if (flag === '--json') console.log(JSON.stringify(rows, null, 1));
else rows.forEach(r => console.log(Object.entries(r).filter(([, v]) => v !== undefined && v !== '' && v !== null && v !== false).map(([k, v]) => k + '=' + v).join(' | ')));
