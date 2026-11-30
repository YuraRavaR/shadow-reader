// Builds from src/: dist/ (Tampermonkey userscript) and docs/ for GitHub Pages: index.html (install page,
// with release notes from CHANGELOG.md) and shadow-reader.js (the app script the bookmarklet loader injects).
// Usage: node scripts/build.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readChangelog, releasesUpTo } from './changelog.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(root, 'src/shadow-reader.js'), 'utf8');
const version = (src.match(/const VERSION = '([^']+)'/) || [])[1];
if (!version) throw new Error('VERSION not found in src/shadow-reader.js');
const pkgVersion = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
if (pkgVersion !== version) throw new Error(`Version mismatch: src/shadow-reader.js has ${version}, package.json has ${pkgVersion}`);
if (!src.includes('/*LAUNCHER*/false')) throw new Error('LAUNCHER marker not found');
const releases = releasesUpTo(readChangelog(root), version, 3); // fails if the current version has no notes

const REPO = 'https://github.com/YuraRavaR/shadow-reader';
const RAW = 'https://raw.githubusercontent.com/YuraRavaR/shadow-reader/main/dist/shadow-reader.user.js';
const PAGES_SCRIPT = 'https://yuraravar.github.io/shadow-reader/shadow-reader.js';

const header = `// ==UserScript==
// @name         Shadow Reader
// @namespace    ${REPO}
// @version      ${version}
// @description  Listen to any web page sentence by sentence, repeat after the voice, record yourself, translate words to Ukrainian and collect them for Anki
// @author       Yurii Kochubailo
// @homepageURL  ${REPO}
// @updateURL    ${RAW}
// @downloadURL  ${RAW}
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
`;

// userscript: shows a launcher button on Fabulang stories, Alt+Shift+L / Tampermonkey menu elsewhere
const userscript = header + src.replace('/*LAUNCHER*/false', 'true');

// script served by Pages for the bookmarklet: opens the panel right away; comments and indentation dropped
const pagesScript = src
  .replace(/^\/\*[\s\S]*?\*\/\n/m, '')
  .split('\n')
  .map(l => l.trim())
  .filter(l => l && !l.startsWith('//'))
  .join('\n') + '\n';

// bookmarklet: a short loader, so one bookmark always runs the version currently on Pages.
// Already loaded by it on this page -> just reopen the panel; otherwise inject the script
// (the timestamp beats the ~10 min Pages cache). Any other Shadow Reader instance on the page
// (an old self-contained bookmarklet, the userscript) is handed over to the fresh script.
// If the script can't load (a strict CSP script-src such as GitHub's, or no internet; the loader
// can't tell which), one alert points to Tampermonkey.
const LOAD_ERROR = 'Не вдалося завантажити Shadow Reader: цей сайт блокує закладки або немає інтернету. '
  + 'На таких сайтах використовуй Tampermonkey — інструкція: yuraravar.github.io/shadow-reader';
const loader = `(function(){var d=document,f=window.__flr,s=d.getElementById('flr-script');`
  + `if(f&&s){f.open();return}if(s)s.remove();`
  + `s=d.createElement('script');s.id='flr-script';s.onerror=()=>alert('${LOAD_ERROR}');`
  + `s.src='${PAGES_SCRIPT}?t='+Date.now();(d.head||d.documentElement).appendChild(s)})()`;
const bookmarklet = 'javascript:' + loader;

const escAttr = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const escText = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

const UK_MONTHS = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня',
  'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
/** "2026-11-28" -> "28 листопада 2026" */
const ukDate = iso => {
  const [y, m, d] = iso.split('-').map(Number);
  if (!UK_MONTHS[m - 1] || d < 1 || d > 31) throw new Error(`CHANGELOG.md: invalid date ${iso}`);
  return `${d} ${UK_MONTHS[m - 1]} ${y}`;
};
// «Що нового»: the current version and the two before it; notes stay in English, as written
const whatsNew = `<section id="whats-new">
<h2>Що нового</h2>
${releases.map(r => `<h3 id="v${r.version}">${r.version} · ${ukDate(r.date)}</h3>
<ul lang="en">
${r.notes.map(n => `  <li>${escText(n)}</li>`).join('\n')}
</ul>`).join('\n')}
<p><a href="${REPO}/blob/main/CHANGELOG.md">Повний список змін</a></p>
</section>`;

const install = readFileSync(join(root, 'src/install.template.html'), 'utf8')
  .replaceAll('%%VERSION%%', version)
  .replace('%%DATE%%', ukDate(releases[0].date))
  .replace('%%WHATS_NEW%%', whatsNew)
  .replaceAll('%%USERSCRIPT_URL%%', RAW)
  .replace('%%BM%%', escAttr(bookmarklet))
  .replace('%%BMTEXT%%', escText(bookmarklet));

mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist/shadow-reader.user.js'), userscript);
mkdirSync(join(root, 'docs'), { recursive: true });
writeFileSync(join(root, 'docs/index.html'), install); // GitHub Pages install page
writeFileSync(join(root, 'docs/shadow-reader.js'), pagesScript); // injected by the bookmarklet loader
console.log(`Shadow Reader v${version}: userscript ${userscript.length} B, Pages script ${pagesScript.length} B, bookmarklet ${bookmarklet.length} B`);
