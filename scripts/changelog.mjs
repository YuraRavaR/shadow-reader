// CHANGELOG.md is the single source of release notes: one section per version, newest first,
// headed "## X.Y.Z — YYYY-MM-DD" and followed by short "- " bullet lines (a bullet may wrap onto
// indented lines). Used by the build for the install page; release tooling can reuse it.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const HEADING = /^## (\d+\.\d+\.\d+) — (\d{4}-\d{2}-\d{2})$/;

/**
 * @typedef {{ version: string, date: string, notes: string[] }} Release
 * `date` is "YYYY-MM-DD" as written; `notes` are the bullet texts without the leading "- ".
 */

/**
 * @param {string} text contents of CHANGELOG.md
 * @returns {Release[]} in file order (newest first)
 */
export function parseChangelog(text) {
  /** @type {Release[]} */
  const releases = [];
  let inBullet = false; // an indented line continues the bullet right above it
  text.split('\n').forEach((/** @type {string} */ raw, /** @type {number} */ i) => {
    const line = raw.trimEnd();
    const current = releases.at(-1);
    if (line.startsWith('## ')) {
      const m = line.match(HEADING);
      if (!m) throw new Error(`CHANGELOG.md line ${i + 1}: expected a heading like "## 1.2.3 — 2026-01-31", got "${line}"`);
      releases.push({ version: m[1], date: m[2], notes: [] });
      inBullet = false;
    } else if (current && line.startsWith('- ')) {
      current.notes.push(line.slice(2).trim());
      inBullet = true;
    } else if (current && inBullet && /^\s+\S/.test(line)) {
      current.notes[current.notes.length - 1] += ' ' + line.trim();
    } else {
      inBullet = false;
    }
  });
  return releases;
}

/** Reads and parses CHANGELOG.md in the repo root. @param {string} root */
export function readChangelog(root) {
  return parseChangelog(readFileSync(join(root, 'CHANGELOG.md'), 'utf8'));
}

/**
 * The release `version` and up to `count - 1` releases before it (newer sections, e.g. notes drafted
 * ahead of a version bump, are skipped). Throws with a clear message if `version` has no section.
 * @param {Release[]} releases
 * @param {string} version
 * @param {number} [count]
 * @returns {Release[]}
 */
export function releasesUpTo(releases, version, count = 1) {
  const i = releases.findIndex(r => r.version === version);
  if (i < 0) {
    throw new Error(`CHANGELOG.md has no section for the current version ${version}. `
      + `Add "## ${version} — YYYY-MM-DD" with its release notes at the top of CHANGELOG.md.`);
  }
  return releases.slice(i, i + count);
}
