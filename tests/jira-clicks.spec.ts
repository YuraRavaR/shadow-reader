import { test, expect, URLS } from './helpers/fixtures';
import type { Page } from '@playwright/test';

// The fixture's stand-in for Jira's inline edit turns a field it opens into this editor.
const openEditors = (page: Page) => page.locator('[data-fixture-editor]');
const DESCRIPTION = '[data-testid="issue.views.field.rich-text.description"]';
const COMMENT = '[data-testid="issue-comment-base.ui.comment.ak-comment.10001-body"]';

test.describe('Jira issue page: clicks on the issue text', () => {
  test('a click on a sentence in the description or a comment goes to it and does not open Jira\'s editor', async ({ reader, page }) => {
    await reader.open('jira');
    await reader.runBookmarklet();
    for (const [i, text] of [[4, 'Customers download the report.csv file every morning.'], [11, 'Three retries should be enough for most outages.'], [0, 'Add a retry limit to the export job']] as const) {
      await reader.sentence(i).click();
      await expect(reader.sentence(i)).toHaveClass(/flr-cur/);
      await expect.poll(async () => (await reader.spoken()).at(-1)).toBe(text);
    }
    await expect(openEditors(page)).toHaveCount(0);
  });

  test('a double-click on a word in the description or a comment translates it and does not open Jira\'s editor', async ({ reader, page }) => {
    await reader.open('jira');
    await reader.runBookmarklet();
    await reader.dblclickWord('nightly');
    await expect(reader.popup).toContainText('[uk] nightly');
    await reader.dblclickWord('outages');
    await expect(reader.popup).toContainText('[uk] outages');
    await page.waitForTimeout(400); // past the wait that tells a click from a double-click
    await expect(openEditors(page)).toHaveCount(0);
    await expect(page.locator('.flr-s.flr-cur')).toHaveText('Add a retry limit to the export job'); // still the first sentence
  });

  test('a phrase selected by dragging in a comment is translated; no editor opens', async ({ reader, page }) => {
    await reader.open('jira');
    await reader.runBookmarklet();
    await reader.dragOver('most outages');
    await expect(reader.popup).toContainText('[uk] most outages');
    await expect(openEditors(page)).toHaveCount(0);
  });

  test('a link in the description still works with the panel open', async ({ reader, page }) => {
    await reader.open('jira');
    await reader.runBookmarklet();
    const linked = new URL('/browse/ONE-7', URLS.jira).href;
    await page.route(linked, r => r.fulfill({ body: '<title>ONE-7</title>', contentType: 'text/html' }));
    await page.locator(`${DESCRIPTION} a`, { hasText: 'ONE-7' }).click();
    await expect(page).toHaveURL(linked);
  });

  test('the rest of the field still reaches Jira: a click on the description\'s code block opens the editor', async ({ reader, page }) => {
    await reader.open('jira');
    await reader.runBookmarklet();
    await page.getByText('export.retries = 3').click();
    await expect(page.locator(`${DESCRIPTION} [data-fixture-editor]`)).toHaveCount(1);
  });

  test('a click on a mention in a comment still reaches Jira (its profile card opens) with the panel open', async ({ reader, page }) => {
    await reader.open('jira');
    await reader.runBookmarklet();
    await page.getByRole('button', { name: '@Sam Builder' }).click();
    await expect(page.locator('[data-fixture-profile-card="sam"]')).toHaveCount(1);
  });

  test('after the app reads a selection instead of the issue, a click on the issue\'s text opens Jira\'s editor', async ({ reader, page }) => {
    await reader.open('jira');
    await reader.runBookmarklet();
    await reader.panel.locator('.flr-x').click();
    // Jira renders the summary again, and a phrase in a comment is selected: the next run reads only the selection
    await page.evaluate(() => {
      const h1 = document.querySelector('h1')!;
      h1.textContent = h1.textContent;
      const p = document.querySelector('[data-testid="issue-comment-base.ui.comment.ak-comment.10003-body"] p')!;
      getSelection()!.selectAllChildren(p);
    });
    await reader.runBookmarklet();
    expect(await reader.sentences()).toEqual(["Let's start with a fixed delay, @Sam Builder.", 'We can tune it later.']);
    await page.locator(DESCRIPTION).getByText('The nightly export job').click();
    await expect(page.locator(`${DESCRIPTION} [data-fixture-editor]`)).toHaveCount(1);
  });

  test('with the panel closed (✕ or Esc twice), a click on the text opens Jira\'s editor again', async ({ reader, page }) => {
    await reader.open('jira');
    await reader.runBookmarklet();
    await reader.panel.locator('.flr-x').click();
    await reader.sentence(1).click();
    await expect(page.locator(`${DESCRIPTION} [data-fixture-editor]`)).toHaveCount(1);

    await reader.runBookmarklet();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(reader.panel).toBeHidden();
    await page.locator(COMMENT).getByText('I agree with the limit.').click();
    await expect(page.locator(`${COMMENT} [data-fixture-editor]`)).toHaveCount(1);
    expect(await reader.spoken()).not.toContain('I agree with the limit.');
  });
});
