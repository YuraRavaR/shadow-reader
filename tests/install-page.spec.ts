import { test, expect, openInstallPage } from './helpers/fixtures';
import { VERSION, RELEASE_DATE as releaseDate, RELEASES } from './helpers/changelog';

/** A changelog date as a Ukrainian reader expects it, e.g. "2026-11-28" -> "28 листопада 2026". */
const toUkDate = (iso: string | undefined) => new Date(`${iso}T00:00:00Z`)
  .toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  .replace(/ р\.$/, '');
const ukDate = toUkDate(releaseDate);

test.describe('Install page', () => {
  test('header shows the current version and its release date, and links to what is new', async ({ page, pageErrors }) => {
    void pageErrors;
    expect(releaseDate, `CHANGELOG.md has a section for ${VERSION}`).toBeTruthy();
    await openInstallPage(page);
    await expect(page.locator('h1')).toContainText(`v${VERSION} · ${ukDate} · що нового ↓`);

    await page.getByRole('link', { name: 'що нового ↓' }).click();
    await expect(page.getByRole('heading', { name: 'Що нового', exact: true })).toBeInViewport();
  });

  test('«Що нового» lists the current version and up to two before it, newest first, with their notes, and links to the full changelog', async ({ page, pageErrors }) => {
    void pageErrors;
    const current = RELEASES.findIndex(r => r.version === VERSION);
    expect(current, `CHANGELOG.md has a section for ${VERSION}`).toBeGreaterThanOrEqual(0);
    const shown = RELEASES.slice(current, current + 3); // newer sections (drafted ahead of a bump) are not shown
    for (const r of shown) expect(r.notes.length, `CHANGELOG.md has notes for ${r.version}`).toBeGreaterThan(0);

    await openInstallPage(page);
    const whatsNew = page.locator('section#whats-new');
    await expect(whatsNew.getByRole('heading', { level: 3 }))
      .toHaveText(shown.map(r => `${r.version} · ${toUkDate(r.date)}`));
    const lists = whatsNew.getByRole('list');
    await expect(lists).toHaveCount(shown.length);
    for (const [i, r] of shown.entries()) {
      await expect(lists.nth(i).getByRole('listitem'), `notes of ${r.version}`).toHaveText(r.notes);
    }

    await expect(whatsNew.getByRole('link', { name: 'Повний список змін' }))
      .toHaveAttribute('href', 'https://github.com/YuraRavaR/shadow-reader/blob/main/CHANGELOG.md');
  });
});
