import { test, expect, MYMEMORY } from './helpers/fixtures';

// Google Translate is unavailable in every test here; MyMemory reports its errors with HTTP 200, as a translation
const QUOTA = 'Не вдалося перекласти (вичерпано денний ліміт перекладів).';
const FAILURES = [
  { name: 'an error status', answer: MYMEMORY.error, message: 'Не вдалося перекласти (помилка сервісу 403).' },
  { name: 'the quota used up, by the status', answer: MYMEMORY.quotaStatus, message: QUOTA },
  { name: 'the quota used up, by the flag', answer: MYMEMORY.quotaFlag, message: QUOTA },
  { name: 'the quota used up, by the text', answer: MYMEMORY.quotaText, message: QUOTA },
];

test.describe('Errors of the fallback translator', () => {
  test.beforeEach(async ({ reader }) => {
    await reader.open('fabulang');
    await reader.runBookmarklet();
  });

  for (const { name, answer, message } of FAILURES) {
    test(`${name}: the popup and T say the translation failed`, async ({ reader, page }) => {
      await reader.myMemoryAnswers(answer);
      await page.keyboard.press('t');
      await expect(reader.translation).toHaveText(message);
      await reader.dblclickWord('whispered');
      await expect(reader.popup.locator('.flr-pop-b')).toHaveText(message);
    });
  }

  test('after an error, playing the sentence again or opening the popup again asks again', async ({ reader, page }) => {
    await reader.myMemoryAnswers(MYMEMORY.error);
    await page.keyboard.press('t');
    await expect(reader.translation).toContainText('Не вдалося перекласти');
    await reader.dblclickWord('whispered');
    await expect(reader.popup).toContainText('Не вдалося перекласти');

    await reader.myMemoryAnswers();
    await reader.dblclickWord('whispered');
    await expect(reader.popup.locator('.flr-pop-main')).toHaveText('[mm] whispered');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Space');
    await expect(reader.translation).toHaveText('[mm] "I\'d love to work there," Alan whispered.');
  });

  test('a word saved after an error has no translation, and gets one when it is translated later', async ({ reader, page }) => {
    const words = page.locator('#flr-panel .flr-li b').locator('..');
    await reader.myMemoryAnswers(MYMEMORY.quotaText);
    await reader.dblclickWord('whispered');
    await expect(reader.popup).toContainText('Не вдалося перекласти');
    await reader.popup.locator('.flr-save').click();
    await reader.listButton.click();
    await expect(words).toHaveText('whispered"I\'d love to work there," Alan whispered.'); // the word and its sentence

    await reader.myMemoryAnswers();
    await reader.dblclickWord('whispered');
    await expect(words).toHaveText('whispered — [mm] whispered"I\'d love to work there," Alan whispered.');
  });

  test('a translation is shown when its status is a string', async ({ reader }) => {
    await reader.myMemoryAnswers(MYMEMORY.stringStatus);
    await reader.dblclickWord('whispered');
    await expect(reader.popup.locator('.flr-pop-main')).toHaveText('прошепотів');
  });
});
