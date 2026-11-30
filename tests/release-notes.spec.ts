// `npm run notes` prints the current version's CHANGELOG.md section for the GitHub Release body
// (see RELEASING.md). It runs here as a child process, against the real repo and against small
// throwaway repos (package.json + src/shadow-reader.js + CHANGELOG.md) passed as its argument.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, VERSION, NOTES } from './helpers/changelog';

/** Runs `npm run --silent notes [-- repoRoot]` from the repo root. */
function notes(repoRoot?: string) {
  const args = ['run', '--silent', 'notes', ...(repoRoot ? ['--', repoRoot] : [])];
  const r = spawnSync('npm', args, { cwd: ROOT, encoding: 'utf8' });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

/** A minimal repo at version `version` with the given CHANGELOG.md. */
function fakeRepo(dir: string, version: string, changelog: string) {
  mkdirSync(join(dir, 'src'), { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'fake', version }));
  writeFileSync(join(dir, 'src/shadow-reader.js'), `(() => {\n  const VERSION = '${version}';\n})();\n`);
  writeFileSync(join(dir, 'CHANGELOG.md'), changelog);
  return dir;
}

test.describe('npm run notes', () => {
  test('prints the current version\'s notes from this repo\'s CHANGELOG.md, nothing else', () => {
    expect(NOTES.length, `CHANGELOG.md has notes for ${VERSION}`).toBeGreaterThan(0);

    const r = notes();
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(NOTES.map(n => `- ${n}\n`).join('')); // no heading, no npm "> ..." lines
  });

  test('prints only the bullets of the current version, a wrapped bullet on one line', () => {
    const repo = fakeRepo(test.info().outputPath('repo'), '2.1.0', `# Changelog

## 2.2.0 — 2027-02-01

- Drafted ahead of the version bump.

## 2.1.0 — 2027-01-15

- Dictation mode.
- Saved words are highlighted on other pages
  of the same site.

## 2.0.0 — 2026-12-20

- Older note.
`);
    const r = notes(repo);
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('- Dictation mode.\n- Saved words are highlighted on other pages of the same site.\n');
  });

  test('fails and says what to add when the current version has no section', () => {
    const repo = fakeRepo(test.info().outputPath('repo'), '2.1.0', `# Changelog

## 2.0.0 — 2026-12-20

- Older note.
`);
    const r = notes(repo);
    expect(r.status).not.toBe(0);
    expect(r.stdout).toBe('');
    expect(r.stderr).toContain('CHANGELOG.md has no section for the current version 2.1.0');
    expect(r.stderr).toContain('## 2.1.0 — YYYY-MM-DD');
  });

  test('fails when the current version\'s section has no notes', () => {
    const repo = fakeRepo(test.info().outputPath('repo'), '2.1.0', `# Changelog

## 2.1.0 — 2027-01-15

## 2.0.0 — 2026-12-20

- Older note.
`);
    const r = notes(repo);
    expect(r.status).not.toBe(0);
    expect(r.stdout).toBe('');
    expect(r.stderr).toContain('CHANGELOG.md section 2.1.0 has no notes');
  });
});
