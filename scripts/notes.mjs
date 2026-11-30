// Prints the current version's CHANGELOG.md notes as Markdown bullets (no heading): the GitHub
// Release body. Fails if the version has no section. See RELEASING.md.
// Usage: npm run --silent notes [-- <repo root>]   (--silent keeps npm's "> ..." lines out of stdout)
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readChangelog, releasesUpTo } from './changelog.mjs';
import { readVersion } from './version.mjs';

const root = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '..');
try {
  const [release] = releasesUpTo(readChangelog(root), readVersion(root));
  if (!release.notes.length) {
    throw new Error(`CHANGELOG.md section ${release.version} has no notes. Add "- " bullet lines under its heading.`);
  }
  process.stdout.write(release.notes.map(n => `- ${n}\n`).join(''));
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
}
