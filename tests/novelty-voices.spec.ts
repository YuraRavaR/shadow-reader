import { test, expect, withVoices } from './helpers/fixtures';

const FIRST = '"I\'d love to work there," Alan whispered.';

/** The macOS novelty voices Chrome lists on an English page: no use for shadowing. */
const NOVELTY = ['Albert', 'Bad News', 'Bahh', 'Bells', 'Boing', 'Bubbles', 'Cellos', 'Good News', 'Jester', 'Organ', 'Superstar', 'Trinoids', 'Whisper', 'Wobble', 'Zarvox'];

/** A voice list like Chrome's on macOS: the novelty voices mixed in with ordinary ones. */
const MAC_VOICES = [
  ...NOVELTY.slice(0, 7).map(name => ({ name, lang: 'en-US', voiceURI: name })),
  { name: 'Samantha', lang: 'en-US', voiceURI: 'Samantha' },
  { name: 'Daniel', lang: 'en-GB', voiceURI: 'Daniel' },
  { name: 'Eddy (English (US))', lang: 'en-US', voiceURI: 'Eddy (English (US))' },
  ...NOVELTY.slice(7).map(name => ({ name, lang: 'en-US', voiceURI: name })),
  { name: 'Zoe (Premium)', lang: 'en-US', voiceURI: 'Zoe (Premium)' },
  { name: 'Thomas', lang: 'fr-FR', voiceURI: 'Thomas' },
];

test.describe('macOS novelty voices', () => {
  test.beforeEach(async ({ page }) => {
    await withVoices(page, MAC_VOICES);
  });

  test('are not offered in the voice list; the ordinary voices keep their order and the default pick', async ({ reader, page }) => {
    await reader.open('fabulang');
    await reader.runBookmarklet();
    await reader.openSettings();

    const voice = reader.settings.locator('[data-a=voice]');
    await expect(voice.locator('option')).toHaveText(['Zoe (Premium) (en-US)', 'Daniel (en-GB)', 'Samantha (en-US)', 'Eddy (English (US)) (en-US)']);
    await expect(voice.locator('option:checked')).toHaveText('Zoe (Premium) (en-US)');

    await page.keyboard.press('Escape'); // closes the section
    await page.keyboard.press('Space');
    await expect.poll(() => reader.utterances()).toEqual([{ text: FIRST, voice: 'Zoe (Premium)', rate: 0.9 }]);
  });

  test('a novelty voice saved for the site gives way to the default voice', async ({ reader, page }) => {
    await page.addInitScript(() => localStorage.setItem('flr-voice', JSON.stringify('Bahh')));
    await reader.open('fabulang');
    await reader.runBookmarklet();
    await reader.openSettings();

    await expect(reader.settings.locator('[data-a=voice] option:checked')).toHaveText('Zoe (Premium) (en-US)');

    await page.keyboard.press('Escape');
    await page.keyboard.press('Space');
    await expect.poll(() => reader.utterances()).toEqual([{ text: FIRST, voice: 'Zoe (Premium)', rate: 0.9 }]);
  });

  test('an ordinary voice saved for the site is still used', async ({ reader, page }) => {
    await page.addInitScript(() => localStorage.setItem('flr-voice', JSON.stringify('Samantha')));
    await reader.open('fabulang');
    await reader.runBookmarklet();
    await reader.openSettings();

    await expect(reader.settings.locator('[data-a=voice] option:checked')).toHaveText('Samantha (en-US)');

    await page.keyboard.press('Escape');
    await page.keyboard.press('Space');
    await expect.poll(() => reader.utterances()).toEqual([{ text: FIRST, voice: 'Samantha', rate: 0.9 }]);
  });
});
