// What the tests expect from CHANGELOG.md, read straight from the file (independently of scripts/changelog.mjs).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const ROOT = join(__dirname, '..', '..');
export const VERSION: string = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
const CHANGELOG = readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8');

export type Release = { version: string; date: string | undefined; notes: string[] };
/** Every "## X.Y.Z — YYYY-MM-DD" section, in file order (newest first). */
export const RELEASES: Release[] = CHANGELOG.split(/^## /m).slice(1).map(section => ({
  version: section.split(' ')[0],
  date: (section.match(/^\S+ — (\d{4}-\d{2}-\d{2})\n/) ?? [])[1],
  // bullet texts without "- ", a wrapped bullet joined onto one line
  notes: section.replace(/\n[ \t]+(?=\S)/g, ' ')
    .split('\n').filter(l => l.startsWith('- ')).map(l => l.slice(2).trim()),
}));
const CURRENT = RELEASES.find(r => r.version === VERSION);

/** The release date of the current version (heading "## X.Y.Z — YYYY-MM-DD"), or undefined. */
export const RELEASE_DATE: string | undefined = CURRENT?.date;

/** The current version's notes: bullet texts without "- ", a wrapped bullet joined onto one line. */
export const NOTES: string[] = CURRENT?.notes ?? [];
