import { test, expect, type Reader } from './helpers/fixtures';
import type { Page } from '@playwright/test';

// The default viewport is 1280×720: the default panel is 788px wide (760 and its padding), centred, 14px above the window's bottom.
const VW = 1280, VH = 720;

/** Changes the window size and waits two frames: the browser reports a resize on its next frame. */
async function resizeWindow(page: Page, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

/** Where the panel sits on a 1280×720 window when nothing is remembered: as before this feature. */
const DEFAULT = { x: 246, width: 788, bottom: VH - 14 };

test('each site keeps its own layout; a site without one shows the default panel', async ({ reader }) => {
  await reader.open('blog');
  await reader.runBookmarklet();
  await reader.dragPanel('e', -200, 0);
  await reader.dragPanel('top', -150, -200);
  const blog = await reader.panelBox();
  await reader.open('docs');
  await reader.runBookmarklet();
  const docs = await reader.panelBox();
  expect(docs.x).toBeCloseTo(DEFAULT.x, 0);
  expect(docs.width).toBeCloseTo(DEFAULT.width, 0);
  expect(docs.y + docs.height).toBeCloseTo(DEFAULT.bottom, 0);
  await reader.open('blog');
  await reader.runBookmarklet();
  expect(await reader.panelBox()).toEqual(blog);
});

test.describe('Panel size and place', () => {
  test.beforeEach(async ({ reader }) => {
    await reader.open('fabulang');
    await reader.runBookmarklet();
  });

  test('dragging the top row moves the panel, and the panel keeps its size', async ({ reader }) => {
    const before = await reader.panelBox();
    await reader.dragPanel('top', -150, -200);
    const after = await reader.panelBox();
    expect(after.x).toBeCloseTo(before.x - 150, 0);
    expect(after.y).toBeCloseTo(before.y - 200, 0);
    expect(after.width).toBeCloseTo(before.width, 0);
    expect(after.height).toBeCloseTo(before.height, 0);
  });

  // dx, dy of each drag, and how each side of the panel should follow: [left, top, right, bottom]
  const RESIZES = [
    ['n', 0, -60, [0, -60, 0, 0]], ['s', 0, -40, [0, 0, 0, -40]],
    ['e', -100, 0, [0, 0, -100, 0]], ['w', 100, 0, [100, 0, 0, 0]],
    ['nw', 80, -50, [80, -50, 0, 0]], ['ne', -80, -50, [0, -50, -80, 0]],
    ['sw', 80, -30, [80, 0, 0, -30]], ['se', -80, -30, [0, 0, -80, -30]],
  ] as const;
  for (const [handle, dx, dy, [l, t, r, b]] of RESIZES) {
    test(`dragging the ${handle} ${handle.length > 1 ? 'corner' : 'edge'} resizes the panel by that side only`, async ({ reader }) => {
      await reader.dragPanel('n', 0, -150); // room to shrink from any side
      const p = await reader.panelBox();
      await reader.dragPanel(handle, dx, dy);
      const q = await reader.panelBox();
      expect(q.x).toBeCloseTo(p.x + l, 0);
      expect(q.y).toBeCloseTo(p.y + t, 0);
      expect(q.x + q.width).toBeCloseTo(p.x + p.width + r, 0);
      expect(q.y + q.height).toBeCloseTo(p.y + p.height + b, 0);
    });
  }

  test('the panel is never smaller than 340×180', async ({ reader }) => {
    await reader.dragPanel('nw', 900, 600);
    let q = await reader.panelBox();
    expect(q.width).toBeCloseTo(340, 0);
    expect(q.height).toBeGreaterThanOrEqual(179.5);
    await reader.dragPanel('se', -900, -600);
    q = await reader.panelBox();
    expect(q.width).toBeCloseTo(340, 0);
    expect(q.height).toBeGreaterThanOrEqual(179.5);
  });

  test('dragging or resizing never takes the panel out of the window', async ({ reader }) => {
    const inside = async () => {
      const q = await reader.panelBox();
      expect(q.x).toBeGreaterThanOrEqual(0);
      expect(q.y).toBeGreaterThanOrEqual(0);
      expect(q.x + q.width).toBeLessThanOrEqual(VW + 0.5);
      expect(q.y + q.height).toBeLessThanOrEqual(VH + 0.5);
      return q;
    };
    await reader.dragPanel('top', -1500, -1500);
    expect(await inside()).toMatchObject({ x: 0, y: 0 });
    await reader.dragPanel('se', 3000, 3000); // as big as the window
    const q = await inside();
    expect(q.width).toBeCloseTo(VW, 0);
    expect(q.y + q.height).toBeCloseTo(VH, 0);
    await reader.dragPanel('nw', 900, 400);
    await reader.dragPanel('top', 1500, 1500);
    const r = await inside();
    expect(r.x + r.width).toBeCloseTo(VW, 0);
    expect(r.y + r.height).toBeCloseTo(VH, 0);
  });

  test.describe('with a long sentence from the clipboard', () => {
    test.use({ permissions: ['clipboard-read', 'clipboard-write'] });
    test('a taller panel shows the whole sentence without scrolling inside the panel', async ({ reader, page }) => {
      const long = 'The tester opens the shared folder, finds the archive that the customer uploaded last week, ' +
        'checks that every shapefile inside it has the projection the map expects, writes down the ones that do not, ' +
        'and then asks the developer whether the import should reject such files or convert them quietly before ' +
        'the citation of the asset is shown on the map to the reviewers of the project, who will want to see every ' +
        'feature in its right place and will ask about any file that was changed on the way.';
      await page.evaluate(t => navigator.clipboard.writeText(t), long);
      await reader.button('clip').click();
      await expect(reader.text).toHaveText(long);
      const cut = () => reader.text.evaluate(el => el.scrollHeight > el.clientHeight);
      expect(await cut()).toBe(true);
      await reader.dragPanel('n', 0, -200);
      expect(await cut()).toBe(false);
    });
  });

  for (const [what, open, section] of [
    ['«Налаштування»', 'settings', '.flr-set'], ['«Мої слова»', 'list', '.flr-list'],
  ] as const) {
    test(`opening ${what} adds its height above: the sentence area keeps its size and the bottom edge stays`, async ({ reader }) => {
      await reader.dragPanel('n', 0, -100);
      await reader.dragPanel('top', -200, -50);
      const p = await reader.panelBox(), t = (await reader.text.boundingBox())!;
      await reader.button(open).click();
      await expect(reader.panel.locator(section)).toBeVisible();
      const q = await reader.panelBox(), u = (await reader.text.boundingBox())!;
      expect(q.height).toBeGreaterThan(p.height + 20);
      expect(q.y + q.height).toBeCloseTo(p.y + p.height, 0);
      expect(q.x).toBeCloseTo(p.x, 0);
      expect(u.height).toBeCloseTo(t.height, 0);
    });
  }

  test('«Диктант» shows its field on top of the chosen sentence area, with the bottom edge in place', async ({ reader, page }) => {
    await reader.dragPanel('n', 0, -100);
    const chosen = (await reader.text.boundingBox())!.height;
    await reader.setMode('Диктант');
    await reader.button('settings').click(); // close the section again
    const p = await reader.panelBox();
    await reader.dictation.fill('love to work');
    await page.keyboard.press('Enter');
    await expect(reader.original).toBeVisible();
    const q = await reader.panelBox();
    expect(q.y + q.height).toBeCloseTo(p.y + p.height, 0);
    expect(q.height).toBeCloseTo(p.height, 0); // the result fills the chosen area instead of stretching the panel
    const field = (await reader.dictation.boundingBox())!, area = (await reader.panel.locator('.flr-dict').boundingBox())!;
    expect(area.height).toBeGreaterThanOrEqual(field.height + chosen); // the field adds its height on top
  });

  test('a section that would push the panel past the top of the window shifts it down instead', async ({ reader }) => {
    await reader.dragPanel('top', 0, -1500);
    await reader.button('list').click();
    await expect(reader.panel.locator('.flr-list')).toBeVisible();
    const q = await reader.panelBox();
    expect(q.y).toBeCloseTo(0, 0);
    expect(q.y + q.height).toBeLessThanOrEqual(VH + 0.5);
  });

  test('a smaller window brings the panel into view; a large one again restores the chosen layout', async ({ reader, page }) => {
    await reader.dragPanel('n', 0, -150);
    await reader.dragPanel('top', 200, -100);
    const chosen = await reader.panelBox();
    await resizeWindow(page, { width: 900, height: 420 });
    const q = await reader.panelBox();
    expect(q.x).toBeGreaterThanOrEqual(0);
    expect(q.y).toBeGreaterThanOrEqual(0);
    expect(q.x + q.width).toBeLessThanOrEqual(900.5);
    expect(q.y + q.height).toBeLessThanOrEqual(420.5);
    await resizeWindow(page, { width: 640, height: 420 }); // narrower than the panel itself
    const r = await reader.panelBox();
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width).toBeLessThanOrEqual(640.5);
    await resizeWindow(page, { width: VW, height: VH });
    expect(await reader.panelBox()).toEqual(chosen);
  });

  test('size and place survive closing and reopening, and a reload with a new bookmarklet run', async ({ reader, page }) => {
    await reader.dragPanel('w', 150, 0);
    await reader.dragPanel('n', 0, -120);
    await reader.dragPanel('top', -100, -80);
    const chosen = await reader.panelBox();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(reader.panel).toBeHidden();
    await reader.runBookmarklet();
    expect(await reader.panelBox()).toEqual(chosen);
    await page.reload();
    await reader.runBookmarklet();
    expect(await reader.panelBox()).toEqual(chosen);
  });

  test('a double-click on the top row restores the default size and place, also after a reload', async ({ reader, page }) => {
    const fresh = await reader.panelBox();
    await reader.dragPanel('nw', 200, -150);
    await reader.dragPanel('top', -100, -100);
    const top = (await reader.top.boundingBox())!;
    await page.mouse.dblclick(top.x + 20, top.y + top.height / 2);
    expect(await reader.panelBox()).toEqual(fresh);
    await page.reload();
    await reader.runBookmarklet();
    expect(await reader.panelBox()).toEqual(fresh);
  });

  test('with nothing remembered the panel sits where it always did; a click on the top row changes nothing', async ({ reader, page }) => {
    const p = await reader.panelBox();
    expect(p.x).toBeCloseTo(DEFAULT.x, 0);
    expect(p.width).toBeCloseTo(DEFAULT.width, 0);
    expect(p.y + p.height).toBeCloseTo(DEFAULT.bottom, 0);
    const top = (await reader.top.boundingBox())!;
    await page.mouse.click(top.x + 20, top.y + top.height / 2);
    await resizeWindow(page, { width: 1000, height: VH }); // the default panel follows the window: it is centred
    const q = await reader.panelBox();
    expect(q.x + q.width / 2).toBeCloseTo(500, 0);
  });

  test('✕ in the top row closes the panel instead of starting a drag', async ({ reader }) => {
    await reader.top.locator('.flr-x').click();
    await expect(reader.panel).toBeHidden();
  });

  test('a drag ending over the page selects no text and opens no translation', async ({ reader, page }) => {
    await reader.dragPanel('n', 0, -100);
    const word = (await reader.sentence(4).boundingBox())!; // «Alan rang the bell…», above the panel
    const p = await reader.panelBox();
    // the bottom edge, dragged up past the smallest size: the pointer ends over the page text
    const end = await reader.dragPanel('s', 0, word.y + word.height / 2 - (p.y + p.height - 1));
    expect(end.y).toBeLessThan((await reader.panelBox()).y);
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => getSelection()!.toString())).toBe('');
    await expect(reader.popup).toBeHidden();
    expect(await reader.spoken()).toEqual([]);
  });

  test('below about 600px of width the buttons show only their icons and keep their tooltips', async ({ reader, page }) => {
    const shown = () => page.locator('#flr-panel .flr-row').first().locator('button').evaluateAll((bs: HTMLButtonElement[]) => bs
      .filter(b => getComputedStyle(b).display !== 'none')
      .map(b => [(getComputedStyle(b, '::before').content.replace(/^"|"$|^none$/g, '') + b.innerText).trim(), b.title]));
    const wide = await shown();
    expect(wide.map(([text]) => text)).toEqual(['⏮', '▶ Слухати', '⏭', 'Авто-пауза', '⏺', '🐢', '🔇', '🎙 Записати себе', '▶ Мій запис',
      '🇺🇦 Переклад', '📒 Мої слова (0)', '📋 З буфера', '⚙']);

    await reader.dragPanel('e', -(788 - 580), 0);
    expect((await reader.panelBox()).width).toBeCloseTo(580, 0);
    const narrow = await shown();
    expect(narrow.map(([text]) => text)).toEqual(['⏮', '▶', '⏭', '🔁', '⏺', '🐢', '🔇', '🎙', '▶', '🇺🇦', '📒', '📋', '⚙']);
    expect(narrow.map(([, title]) => title)).toEqual(wide.map(([, title]) => title));
    await page.keyboard.press('Space');
    await expect(reader.button('play')).toHaveText('■', { useInnerText: true });

    await reader.dragPanel('e', 40, 0);
    expect((await shown()).map(([text]) => text)).toContain('🎙 Записати себе');
  });

  test.describe('the translation popup is never covered by the panel', () => {
    const apart = async (reader: Reader) => {
      await expect(reader.popup.locator('.flr-pop-main')).toBeVisible();
      const a = (await reader.popup.boundingBox())!, b = await reader.panelBox();
      const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
      expect(overlap, `popup ${JSON.stringify(a)} and panel ${JSON.stringify(b)} overlap`).toBe(false);
    };
    test('at the default place', async ({ reader }) => {
      await reader.dblclickWord('Tanya');
      await apart(reader);
    });
    test('with the panel at the top of the window, just above the word', async ({ reader }) => {
      const word = (await reader.sentence(5).boundingBox())!; // «Tanya held out her hand.»
      await reader.dragPanel('nw', 0, 300); // smaller, so that it fits above the word
      const p = await reader.panelBox();
      await reader.dragPanel('top', -1500, word.y - 6 - (p.y + p.height)); // and over the word's column
      expect((await reader.panelBox()).y + (await reader.panelBox()).height).toBeLessThan(word.y);
      await reader.dblclickWord('Tanya');
      await apart(reader);
    });
    test('with the panel just under the word', async ({ reader }) => {
      const word = (await reader.sentence(0).boundingBox())!;
      await reader.dragPanel('top', -1500, word.y + word.height + 6 - (await reader.panelBox()).y);
      await reader.dblclickWord('whispered');
      await apart(reader);
    });
  });

  test('a panel made small while a section was open is still at least 180px tall once the section closes', async ({ reader }) => {
    await reader.dragPanel('w', -400, 0);
    await reader.dragPanel('e', 400, 0); // the whole window wide: the buttons take one row, so the rest of the panel is short
    await reader.openSettings();
    await reader.dragPanel('n', 0, 600);
    await reader.button('settings').click();
    await expect(reader.settings).toBeHidden();
    expect((await reader.panelBox()).height).toBeGreaterThanOrEqual(179.5);
  });

  test('moving the panel in a small window keeps the chosen size for when the window is large again', async ({ reader, page }) => {
    await reader.dragPanel('n', 0, -250);
    await reader.dragPanel('top', 0, -50);
    const chosen = await reader.panelBox();
    await resizeWindow(page, { width: 700, height: 360 });
    await reader.dragPanel('top', 0, 20);
    await resizeWindow(page, { width: VW, height: VH });
    const q = await reader.panelBox();
    expect(q.width).toBeCloseTo(chosen.width, 0);
    expect(q.height).toBeCloseTo(chosen.height, 0);
  });

  test('playback scrolls the sentence into the part of the window the panel leaves free, also when it is at the top', async ({ reader, page }) => {
    await page.addStyleTag({ content: 'main p { margin: 500px 0 }' }); // a long page that playback has to scroll
    await reader.dragPanel('top', 0, -1500);
    await reader.dragPanel('s', 0, 100);
    const covered = async (i: number) => {
      const s = (await reader.sentence(i).boundingBox())!, p = await reader.panelBox();
      return s.y < p.y + p.height && p.y < s.y + s.height || s.y < 0 || s.y + s.height > VH;
    };
    await page.keyboard.press('Space');
    for (let i = 1; i <= 4; i++) {
      await page.keyboard.press('ArrowRight');
      await expect.poll(() => covered(i), { message: `sentence ${i} hidden under the panel or off-screen` }).toBe(false);
    }
  });

  test('the cursor changes near the edges and corners, and shows «move» over the top row', async ({ reader }) => {
    const p = await reader.panelBox();
    const midX = p.x + p.width / 2, midY = p.y + p.height / 2, right = p.x + p.width - 1, bottom = p.y + p.height - 1;
    expect(await reader.cursorAt(midX, p.y + 1)).toBe('ns-resize');
    expect(await reader.cursorAt(midX, bottom)).toBe('ns-resize');
    expect(await reader.cursorAt(p.x + 1, midY)).toBe('ew-resize');
    expect(await reader.cursorAt(right, midY)).toBe('ew-resize');
    expect(await reader.cursorAt(p.x + 1, p.y + 1)).toBe('nwse-resize');
    expect(await reader.cursorAt(right, bottom)).toBe('nwse-resize');
    expect(await reader.cursorAt(right, p.y + 1)).toBe('nesw-resize');
    expect(await reader.cursorAt(p.x + 1, bottom)).toBe('nesw-resize');
    const top = (await reader.top.boundingBox())!;
    expect(await reader.cursorAt(top.x + 20, top.y + top.height / 2)).toBe('move');
    expect(await reader.cursorAt(midX, midY)).not.toMatch(/resize|move/);
  });
});
