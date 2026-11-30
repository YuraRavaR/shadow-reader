// What the tests expect from CHANGELOG.md, read straight from the file (independently of scripts/changelog.mjs).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const ROOT = join(__dirname, '..', '..');
export const VERSION: string = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
const CHANGELOG = readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8');
/** The current version's section, from just after "## " to the next heading. */
const SECTION = CHANGELOG.split(/^## /m).find(s => s.startsWith(`${VERSION} — `)) ?? '';

/** The release date of the current version (heading "## X.Y.Z — YYYY-MM-DD"), or undefined. */
export const RELEASE_DATE: string | undefined = (SECTION.match(/^\S+ — (\d{4}-\d{2}-\d{2})\n/) ?? [])[1];

/** The current version's notes: bullet texts without "- ", a wrapped bullet joined onto one line. */
export const NOTES: string[] = SECTION.replace(/\n[ \t]+(?=\S)/g, ' ')
  .split('\n').filter(l => l.startsWith('- ')).map(l => l.slice(2).trim());
