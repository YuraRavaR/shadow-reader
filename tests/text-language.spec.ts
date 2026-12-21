import { test, expect, withVoices, type Reader } from './helpers/fixtures';
import type { Page } from '@playwright/test';

const VOICES = [
  { name: 'Lesya', lang: 'uk-UA', voiceURI: 'lesya' },
  { name: 'Lesya (Enhanced)', lang: 'uk-UA', voiceURI: 'lesya-enhanced' },
  { name: 'Samantha', lang: 'en-US', voiceURI: 'samantha' },
  { name: 'Zoe (Premium)', lang: 'en-US', voiceURI: 'zoe' },
  { name: 'Thomas', lang: 'fr-FR', voiceURI: 'thomas' },
  { name: 'Anna', lang: 'de-DE', voiceURI: 'anna' },
];
const EN_FIRST = 'Why Playwright beats Selenium';
const UK_FIRST = 'Нічний потяг до Одеси', UK_SECOND = 'Потяг вирушив пізно ввечері.';

/** The page says it is in `lang`, whatever its text (set after loading, as some apps do). */
const markPage = (page: Page, lang: string) => page.evaluate(l => { document.documentElement.lang = l; }, lang);
/** The voice of the last utterance. */
const lastVoice = async (reader: Reader) => (await reader.utterances()).at(-1)?.voice;

test.describe('Voice and translation follow the language of the text', () => {
  test.beforeEach(({ page }) => withVoices(page, VOICES));

  test('English text on a lang="uk" page: an English voice, translated into Ukrainian', async ({ reader, page }) => {
    await reader.open('blog');
    await markPage(page, 'uk');
    await reader.runBookmarklet();
    await page.keyboard.press('Space');
    await expect.poll(() => reader.utterances()).toEqual([{ text: EN_FIRST, voice: 'Zoe (Premium)', rate: 0.9 }]);
    await reader.openSettings();
    await expect(reader.settings.locator('[data-a=voice] option')).toHaveText(['Zoe (Premium) (en-US)', 'Samantha (en-US)']);

    await page.keyboard.press('t');
    await expect(reader.translation).toHaveText(`[uk] ${EN_FIRST}`);
    await reader.dblclickWord('years');
    await expect(reader.popup.locator('.flr-pop-main')).toHaveText('[uk] years');
    await reader.popup.locator('[data-a=say]').click();
    await expect.poll(() => reader.spoken()).toEqual([EN_FIRST, 'years']);
    expect(await lastVoice(reader)).toBe('Zoe (Premium)');
  });

  test('Ukrainian text on a lang="uk" page: a Ukrainian voice; the popup and T show English', async ({ reader, page }) => {
    await reader.open('ukrainian');
    await reader.runBookmarklet();
    await page.keyboard.press('Space');
    await expect.poll(() => reader.utterances()).toEqual([{ text: UK_FIRST, voice: 'Lesya (Enhanced)', rate: 0.9 }]);

    await page.keyboard.press('t');
    await expect(reader.translation).toHaveText(`[en] ${UK_FIRST}`);
    await reader.dblclickPanelWord('потяг');
    await expect(reader.popup.locator('.flr-pop-main')).toHaveText('[en] потяг');
    expect(await reader.translations()).toEqual([
      { api: 'google', from: 'uk', to: 'en', text: UK_FIRST },
      { api: 'google', from: 'uk', to: 'en', text: 'потяг' },
    ]);
  });

  test('MyMemory is asked for the same language pair', async ({ reader, page }) => {
    await page.addInitScript(() => { (window as any).__googleDown = true; });
    await reader.open('ukrainian');
    await reader.runBookmarklet();
    await page.keyboard.press('t');
    await expect(reader.translation).toHaveText(`[mm] ${UK_FIRST}`);
    expect((await reader.translations()).at(-1)).toEqual({ api: 'mymemory', from: 'uk', to: 'en', text: UK_FIRST });

    await reader.open('blog');
    await markPage(page, 'uk');
    await reader.runBookmarklet();
    await page.keyboard.press('t');
    await expect(reader.translation).toHaveText(`[mm] ${EN_FIRST}`);
    expect((await reader.translations()).at(-1)).toEqual({ api: 'mymemory', from: 'en', to: 'uk', text: EN_FIRST });
  });

  test('the T button says which language it translates into', async ({ reader, page }) => {
    await reader.open('ukrainian');
    await reader.runBookmarklet();
    await expect(reader.button('tr')).toHaveAttribute('title', 'Показувати переклад речення англійською (T)');
    await expect(reader.button('tr')).toHaveText('🇬🇧 Переклад');
    await reader.open('blog');
    await reader.runBookmarklet();
    await expect(reader.button('tr')).toHaveAttribute('title', 'Показувати переклад речення українською (T)');
    await expect(reader.button('tr')).toHaveText('🇺🇦 Переклад');
  });

  for (const how of ['playing it again', 'coming back to it'] as const) {
    test(`a failed sentence translation is tried again after ${how}, and only then`, async ({ reader, page }) => {
      await page.addInitScript(() => { (window as any).__translationDown = true; });
      await reader.open('blog');
      await reader.runBookmarklet();
      await page.keyboard.press('t');
      await expect(reader.translation).toHaveText('Не вдалося перекласти (HTTP 503).');
      const asked = (await reader.translations()).length;
      await page.keyboard.press('o'); // the panel is drawn again: no new request
      await page.keyboard.press('o');
      await page.waitForTimeout(100);
      expect(await reader.translations()).toHaveLength(asked);

      await page.evaluate(() => { (window as any).__translationDown = false; });
      if (how === 'playing it again') await page.keyboard.press('Space');
      else { await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowLeft'); }
      await expect(reader.translation).toHaveText(`[uk] ${EN_FIRST}`);
    });
  }

  test('«Без тексту»: a failed translation is tried again on coming back, though hidden in between', async ({ reader, page }) => {
    await page.addInitScript(() => { (window as any).__translationDown = true; });
    await reader.open('blog');
    await reader.runBookmarklet();
    await reader.setMode('Без тексту');
    await page.keyboard.press('t');
    await page.keyboard.press('v');
    await expect(reader.translation).toHaveText('Не вдалося перекласти (HTTP 503).');
    await page.evaluate(() => { (window as any).__translationDown = false; });
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('v');
    await expect(reader.translation).toHaveText(`[uk] ${EN_FIRST}`);
  });

  test.describe('«З буфера»', () => {
    test.use({ permissions: ['clipboard-read', 'clipboard-write'] });
    const paste = async (reader: Reader, text: string) => {
      await reader.page.evaluate(t => navigator.clipboard.writeText(t), text);
      await reader.button('clip').click();
      await expect(reader.counter).toContainText('(з буфера)');
    };
    const UK = 'Відкрийте сторінку. Перевірте мапу.', EN = 'Open the asset page. Check the map preview.';

    test('Ukrainian text on an English page: a Ukrainian voice, translated into English', async ({ reader, page }) => {
      await reader.open('blog');
      await reader.runBookmarklet();
      await paste(reader, UK);
      await page.keyboard.press('Space');
      await expect.poll(() => lastVoice(reader)).toBe('Lesya (Enhanced)');
      await page.keyboard.press('t');
      await expect(reader.translation).toHaveText('[en] Відкрийте сторінку.');
      await reader.dblclickPanelWord('сторінку');
      await expect(reader.popup.locator('.flr-pop-main')).toHaveText('[en] сторінку');
    });

    test('English text on a Ukrainian page: an English voice, translated into Ukrainian', async ({ reader, page }) => {
      await reader.open('ukrainian');
      await reader.runBookmarklet();
      await paste(reader, EN);
      await page.keyboard.press('Space');
      await expect.poll(() => lastVoice(reader)).toBe('Zoe (Premium)');
      await page.keyboard.press('t');
      await expect(reader.translation).toHaveText('[uk] Open the asset page.');
    });

    test('the language is the whole text\'s: an English sentence in a mostly Ukrainian text is read with it', async ({ reader, page }) => {
      await reader.open('blog');
      await reader.runBookmarklet();
      await paste(reader, 'Open the map. Перевірте, чи на сторінці видно мапу з усіма об\'єктами.');
      await page.keyboard.press('Space');
      await expect.poll(() => lastVoice(reader)).toBe('Lesya (Enhanced)');
    });

    test('a translation that arrives after the text was replaced is dropped', async ({ reader, page }) => {
      await reader.open('blog');
      await reader.runBookmarklet();
      // the article's translation waits until the test lets it through
      await page.evaluate(() => {
        const w = window as any, answer = w.fetch;
        w.fetch = async (url: string) => {
          if (url.includes('Playwright')) await new Promise(r => { w.__release = r; });
          return answer(url);
        };
      });
      await page.keyboard.press('t');
      await paste(reader, UK);
      await expect(reader.translation).toHaveText('[en] Відкрийте сторінку.');
      await page.evaluate(() => (window as any).__release());
      await expect.poll(async () => (await reader.translations()).length).toBe(2);
      await page.waitForTimeout(100);
      await expect(reader.translation).toHaveText('[en] Відкрийте сторінку.');
    });

    test('a Ukrainian word inside an English text: a Ukrainian voice, translated into English', async ({ reader, page }) => {
      await reader.open('blog');
      await reader.runBookmarklet();
      await paste(reader, 'The Ukrainian word затишок has no exact match in English.');
      await reader.dblclickPanelWord('затишок');
      await expect(reader.popup.locator('.flr-pop-main')).toHaveText('[en] затишок');
      await reader.popup.locator('[data-a=say]').click();
      await expect.poll(() => reader.utterances()).toEqual([{ text: 'затишок', voice: 'Lesya (Enhanced)', rate: 0.9 }]);
      await page.keyboard.press('Space');
      await expect.poll(() => lastVoice(reader)).toBe('Zoe (Premium)');
    });

    test('the voice saved for the site stays its own when another language is read, chosen by hand or not', async ({ reader, page }) => {
      await page.addInitScript(() => localStorage.setItem('flr-voice', JSON.stringify('samantha')));
      await reader.open('blog');
      await reader.runBookmarklet();
      await paste(reader, UK);
      await reader.openSettings();
      const voice = reader.settings.locator('[data-a=voice]');
      await expect(voice.locator('option')).toHaveText(['Lesya (Enhanced) (uk-UA)', 'Lesya (uk-UA)']);
      await expect(voice.locator('option:checked')).toHaveText('Lesya (Enhanced) (uk-UA)');
      await voice.selectOption({ label: 'Lesya (uk-UA)' });
      await expect.poll(() => lastVoice(reader)).toBe('Lesya');

      await paste(reader, EN);
      await expect(voice.locator('option:checked')).toHaveText('Samantha (en-US)');
      await page.keyboard.press('Space');
      await expect.poll(() => lastVoice(reader)).toBe('Samantha');

      await page.reload(); // both choices are remembered
      await reader.runBookmarklet();
      await reader.openSettings();
      await expect(voice.locator('option:checked')).toHaveText('Samantha (en-US)');
      await paste(reader, UK);
      await expect(voice.locator('option:checked')).toHaveText('Lesya (uk-UA)');
    });

    test('as much Latin as Cyrillic, or neither: the page\'s language', async ({ reader, page }) => {
      await reader.open('blog');
      await reader.runBookmarklet();
      const voice = reader.settings.locator('[data-a=voice] option:checked');
      await reader.openSettings();
      for (const text of ['Море mare.', '日本語 123.']) {
        await paste(reader, text);
        await expect(voice).toHaveText('Zoe (Premium) (en-US)');
      }
      await markPage(page, 'uk');
      for (const text of ['Море more.', '日本語 456.']) {
        await paste(reader, text);
        await expect(voice).toHaveText('Lesya (Enhanced) (uk-UA)');
      }
    });
  });

  test('a selection is read in its own language', async ({ reader, page }) => {
    await reader.open('ukrainian');
    await page.evaluate(() => {
      const p = document.querySelectorAll('article p')[1];
      p.textContent = 'The sea appeared outside the window in the morning.';
      getSelection()!.selectAllChildren(p);
    });
    await reader.runBookmarklet();
    await expect(reader.counter).toHaveText('Речення 1 / 1');
    await page.keyboard.press('Space');
    await expect.poll(() => lastVoice(reader)).toBe('Zoe (Premium)');
  });

  test('voices that load late: the ones for the language of the text', async ({ reader, page }) => {
    await page.addInitScript(() => {
      const w = window as any;
      w.__late = w.__voices; w.__voices = [];
      speechSynthesis.addEventListener = ((_: string, f: () => void) => { w.__voicesChanged = f; }) as any;
    });
    await reader.open('blog');
    await markPage(page, 'uk');
    await reader.runBookmarklet();
    await reader.openSettings();
    await expect(reader.settings.locator('[data-a=voice] option')).toHaveCount(0);
    await page.evaluate(() => { const w = window as any; w.__voices = w.__late; w.__voicesChanged(); });
    await expect(reader.settings.locator('[data-a=voice] option')).toHaveText(['Zoe (Premium) (en-US)', 'Samantha (en-US)']);
  });

  for (const [lang, name] of [['de', 'Anna'], ['fr', 'Thomas'], ['de_DE', 'Anna']]) {
    test(`Latin text on a lang="${lang}" page: the page's language, translated into Ukrainian`, async ({ reader, page }) => {
      await reader.open('blog');
      await markPage(page, lang);
      await reader.runBookmarklet();
      await page.keyboard.press('Space');
      await expect.poll(() => lastVoice(reader)).toBe(name);
      await page.keyboard.press('t');
      await expect(reader.translation).toHaveText(`[uk] ${EN_FIRST}`);
      expect((await reader.translations()).at(-1)).toMatchObject({ from: 'auto', to: 'uk' });
    });
  }

  test('a German Fabulang story: the language in the address, translated into Ukrainian', async ({ reader, page }) => {
    await reader.open('fabulangDe');
    await reader.runBookmarklet();
    await page.keyboard.press('Space');
    await expect.poll(() => lastVoice(reader)).toBe('Anna');
    await page.keyboard.press('t');
    await expect(reader.translation).toContainText('[uk] ');
    expect((await reader.translations()).at(-1)).toMatchObject({ from: 'de', to: 'uk' });
  });

  test('an app that replaces its text and its language: the voice and the direction change with it', async ({ reader, page }) => {
    await reader.open('blog');
    await reader.runBookmarklet();
    await page.keyboard.press('t');
    await expect(reader.translation).toHaveText(`[uk] ${EN_FIRST}`);
    await page.evaluate(([a, b]) => {
      document.querySelector('article')!.innerHTML = `<h1>${a}</h1><p>${b}</p>`;
    }, [UK_FIRST, UK_SECOND]);
    await expect(reader.translation).toHaveText(`[en] ${UK_FIRST}`);
    await page.keyboard.press('Space');
    await expect.poll(() => lastVoice(reader)).toBe('Lesya (Enhanced)');
  });

  test('an app that marks its language only after the text was read: the voice and the direction follow', async ({ reader, page }) => {
    await reader.open('blog');
    await reader.runBookmarklet();
    await reader.openSettings();
    await expect(reader.settings.locator('[data-a=voice] option:checked')).toHaveText('Zoe (Premium) (en-US)');
    await markPage(page, 'de');
    await expect(reader.settings.locator('[data-a=voice] option:checked')).toHaveText('Anna (de-DE)');
    await page.keyboard.press('Space');
    await expect.poll(() => lastVoice(reader)).toBe('Anna');
  });
});
