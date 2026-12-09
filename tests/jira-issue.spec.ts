import { test, expect } from './helpers/fixtures';

/** What the panel reads on the fixture's issue: the summary, the description, then the comments not being edited. */
const ISSUE = [
  'Add a retry limit to the export job',
  'The nightly export job retries forever when the storage service is down.',
  'It fills the queue and blocks other jobs.',
  'Context',
  'Customers download the report.csv file every morning.',
  'Scope',
  'Stop after three failed attempts, as in ONE-7.',
  'Send an alert to the on-call channel.',
  'Open questions',
  'Should a manual run reset the counter?',
  'I agree with the limit.',
  'Three retries should be enough for most outages.',
  "Let's start with a fixed delay.",
  'We can tune it later.',
];

test.describe('Jira issue page', () => {
  test('reads the summary, the description and the comment bodies in page order; labels, other fields, authors and dates are left out', async ({ reader }) => {
    await reader.open('jira');
    await reader.runBookmarklet();
    expect(await reader.sentences()).toEqual(ISSUE);
  });

  test('a comment open in the editor is not read, wrapped or highlighted, and its content is unchanged', async ({ reader, page }) => {
    await reader.open('jira');
    const editor = page.locator('#editor');
    const before = await editor.innerHTML();
    await reader.runBookmarklet();
    expect((await reader.sentences()).join(' ')).not.toContain('backoff');
    for (let i = 0; i < ISSUE.length; i++) await page.keyboard.press('ArrowRight'); // past the comment being edited
    await expect(reader.sentence(ISSUE.length - 1)).toHaveClass(/flr-cur/);
    await expect(editor.locator('.flr-s, .flr-cur')).toHaveCount(0);
    expect(await editor.innerHTML()).toBe(before);
  });

  test('the same page without the inline-edit forms (logged out) reads the same way', async ({ reader, page }) => {
    await reader.open('jira');
    await page.evaluate(() => document.querySelectorAll('form').forEach(f => f.replaceWith(...f.childNodes)));
    await reader.runBookmarklet();
    expect(await reader.sentences()).toEqual(ISSUE);
  });

  test('the current sentence is highlighted on the page; arrows move; «Без тексту» and «Диктант» blur the issue', async ({ reader, page }) => {
    await reader.open('jira');
    await reader.runBookmarklet();
    await expect(reader.sentence(0)).toHaveClass(/flr-cur/);
    for (const [key, i] of [['ArrowRight', 1], ['ArrowRight', 2], ['ArrowLeft', 1]] as const) {
      await page.keyboard.press(key);
      await expect(reader.sentence(i)).toHaveClass(/flr-cur/);
      await expect.poll(async () => (await reader.spoken()).at(-1)).toBe(ISSUE[i]);
    }
    await expect(page.locator('.flr-s.flr-cur')).toHaveCount(1);

    for (const mode of ['Без тексту', 'Диктант']) {
      await reader.setMode(mode);
      for (const i of [0, 1, 3, 6, 11]) expect(await reader.readable(i), `${mode}: sentence ${i}`).toBe(false);
    }
    await expect(reader.dictation).toBeVisible();
  });

  test('a phrase selected by dragging in the description is translated and saved with its sentence and the summary as source', async ({ reader, page }) => {
    await reader.open('jira');
    await reader.runBookmarklet();
    const { from, to } = await page.evaluate(phrase => {
      const n = [...document.querySelectorAll('.flr-s')].map(s => s.firstChild as Text).find(t => t.data.includes(phrase))!;
      const i = n.data.indexOf(phrase), r = document.createRange();
      r.setStart(n, i); r.setEnd(n, i + phrase.length);
      const b = r.getBoundingClientRect();
      return { from: { x: b.left + 1, y: b.top + b.height / 2 }, to: { x: b.right - 1, y: b.top + b.height / 2 } };
    }, 'fills the queue');
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 5 });
    await page.mouse.up();
    await expect(reader.popup).toContainText('[uk] fills the queue');
    await reader.popup.locator('.flr-save').click();
    await expect(reader.popup.locator('.flr-save')).toHaveText('✓ У списку');
    const words = await page.evaluate(() => JSON.parse(localStorage.getItem('flr-words')!));
    expect(words).toMatchObject([{ w: 'fills the queue', ctx: 'It fills the queue and blocks other jobs.', story: 'Add a retry limit to the export job' }]);
  });

  test('a page without Jira\'s description field reads as before: text inside forms is skipped', async ({ reader, page }) => {
    await reader.open('jira');
    await page.evaluate(() => document.querySelector('[data-testid="issue.views.field.rich-text.description"]')!.removeAttribute('data-testid'));
    await reader.runBookmarklet();
    expect(await reader.sentences()).toEqual(['Issues in this status are waiting for a decision from the product owner before any work starts.']);
  });
});
