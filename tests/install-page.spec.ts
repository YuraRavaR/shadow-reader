import { test, expect, openInstallPage } from './helpers/fixtures';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '..');
const VERSION: string = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const CHANGELOG = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');

/** The release date written in CHANGELOG.md for the current version (heading "## X.Y.Z — YYYY-MM-DD"). */
const releaseDate = (CHANGELOG.match(new RegExp(`^## ${VERSION.replace(/\./g, '\\.')} — (\\d{4}-\\d{2}-\\d{2})$`, 'm')) ?? [])[1];
/** The same date as a Ukrainian reader expects it, e.g. "28 листопада 2026". */
const ukDate = new Date(`${releaseDate}T00:00:00Z`)
  .toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  .replace(/ р\.$/, '');

test.describe('Install page', () => {
  test('header shows the current version and its release date, and links to what is new', async ({ page, pageErrors }) => {
    void pageErrors;
    expect(releaseDate, `CHANGELOG.md has a section for ${VERSION}`).toBeTruthy();
    await openInstallPage(page);
    await expect(page.locator('h1')).toContainText(`v${VERSION} · ${ukDate} · що нового ↓`);

    await page.getByRole('link', { name: 'що нового ↓' }).click();
    await expect(page.getByRole('heading', { name: 'Що нового', exact: true })).toBeInViewport();
  });

  test('«Що нового» shows the notes of the current version and links to the full changelog', async ({ page, pageErrors }) => {
    void pageErrors;
    const section = CHANGELOG.split(/^## /m).find(s => s.startsWith(`${VERSION} — `)) ?? '';
    const notes = section.replace(/\n[ \t]+(?=\S)/g, ' ') // a bullet may wrap onto indented lines
      .split('\n').filter(l => l.startsWith('- ')).map(l => l.slice(2).trim());
    expect(notes.length, `CHANGELOG.md has notes for ${VERSION}`).toBeGreaterThan(0);

    await openInstallPage(page);
    const whatsNew = page.locator('section#whats-new');
    const versions = whatsNew.getByRole('heading', { level: 3 });
    await expect(versions.first()).toHaveText(`${VERSION} · ${ukDate}`);
    expect(await versions.count()).toBeLessThanOrEqual(3);
    await expect(whatsNew.getByRole('list').first().getByRole('listitem')).toHaveText(notes);

    await expect(whatsNew.getByRole('link', { name: 'Повний список змін' }))
      .toHaveAttribute('href', 'https://github.com/YuraRavaR/shadow-reader/blob/main/CHANGELOG.md');
  });
});
