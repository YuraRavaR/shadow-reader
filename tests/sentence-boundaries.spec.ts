import { test, expect, type Reader } from './helpers/fixtures';

test.describe('Sentence boundaries: abbreviations, initials, headings and dialogue tags', () => {
  test.describe('splitting text', () => {
    test.beforeEach(async ({ reader }) => {
      await reader.open('blog');
      await reader.runBookmarklet();
    });
    const split = (reader: Reader, text: string) =>
      reader.page.evaluate(t => (window as any).__flr.splitSentences(t) as string[], text);

    test('a title such as Mr., Dr. or Sen. does not end the sentence', async ({ reader }) => {
      expect(await split(reader, 'Mr. Smith went to Washington. He met Dr. Jones there.'))
        .toEqual(['Mr. Smith went to Washington.', 'He met Dr. Jones there.']);
      expect(await split(reader, 'Maryland Sen. Chris Van Hollen is challenging Schumer. He said so.'))
        .toEqual(['Maryland Sen. Chris Van Hollen is challenging Schumer.', 'He said so.']);
      expect(await split(reader, 'It is on p. 12. Read it.')).toEqual(['It is on p. 12.', 'Read it.']);
    });

    test('initials do not end the sentence, in any script', async ({ reader }) => {
      expect(await split(reader, 'J. R. R. Tolkien wrote it. It sold well.'))
        .toEqual(['J. R. R. Tolkien wrote it.', 'It sold well.']);
      expect(await split(reader, "In B. F. Skinner's Verbal Behavior (1957) it says so. Read it."))
        .toEqual(["In B. F. Skinner's Verbal Behavior (1957) it says so.", 'Read it.']);
      expect(await split(reader, 'Т. Г. Шевченко написав «Кобзар». Це було давно.'))
        .toEqual(['Т. Г. Шевченко написав «Кобзар».', 'Це було давно.']);
      expect(await split(reader, 'The book (J. Smith) is old. Read it.')).toEqual(['The book (J. Smith) is old.', 'Read it.']);
    });

    test('the number of a heading or a list item stays with its text', async ({ reader }) => {
      expect(await split(reader, '1. Introduction')).toEqual(['1. Introduction']);
      expect(await split(reader, '12. Further reading')).toEqual(['12. Further reading']);
      // a year at the start is not a heading number
      expect(await split(reader, '2019. It was a good year.')).toEqual(['2019.', 'It was a good year.']);
    });

    test('a short dialogue tag stays with its quote', async ({ reader }) => {
      expect(await split(reader, '“Alan!” Tanya shouted. She was angry.'))
        .toEqual(['“Alan!” Tanya shouted.', 'She was angry.']);
      expect(await split(reader, '“Uh… ok?” Alan mumbled. Then he left.'))
        .toEqual(['“Uh… ok?” Alan mumbled.', 'Then he left.']);
      // a longer sentence after the quote is a sentence of its own
      expect(await split(reader, '“Alan!” Tanya walked into the room slowly.'))
        .toEqual(['“Alan!”', 'Tanya walked into the room slowly.']);
    });

    test('numbers, short forms and sentence ends that already split right still do', async ({ reader }) => {
      const same = [
        'See No. 5 on p. 12 of vol. 2, in Fig. 3.',
        'She moved to the U.S. last year.',
        'I live in the U.S. It is big.',
        'The price rose by 2.5 percent.',
        'Bring fruit, e.g. apples, i.e. something sweet, etc. and so on.',
        'We met at 5 p.m. and talked.',
        '“Just be confident!” said Alan\'s mum.',
        'So did I. Then we left.',
        'No. I stayed home.',
      ];
      expect(await Promise.all(same.map(t => split(reader, t)))).toEqual([
        ['See No. 5 on p. 12 of vol. 2, in Fig. 3.'],
        ['She moved to the U.S. last year.'],
        ['I live in the U.S.', 'It is big.'],
        ['The price rose by 2.5 percent.'],
        ['Bring fruit, e.g. apples, i.e. something sweet, etc. and so on.'],
        ['We met at 5 p.m. and talked.'],
        ['“Just be confident!” said Alan\'s mum.'],
        ['So did I.', 'Then we left.'],
        ['No.', 'I stayed home.'],
      ]);
    });
  });

  test('on a page, the highlight and the voice cover the whole sentence', async ({ reader, page }) => {
    await reader.open('news');
    await reader.runBookmarklet();
    const sentences = [
      '1. The race',
      'Maryland Sen. Chris Van Hollen is challenging Schumer.',
      'Voters will decide in June.',
      'His favourite writer is J. R. R. Tolkien, he told reporters.',
      'He reads him every winter.',
      '“Alan!” Tanya shouted.',
      'Nobody in the hall answered her.',
    ];
    expect(await reader.sentences()).toEqual(sentences);
    for (const i of [0, 1, 3, 5]) {
      await reader.sentence(i).click();
      await expect.poll(async () => (await reader.spoken()).at(-1)).toBe(sentences[i]);
      await expect.poll(async () => (await page.locator('.flr-cur').allTextContents()).join('')).toBe(sentences[i]);
    }
  });
});
