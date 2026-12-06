/**
 * E2E tests — the Agenten-Brief button (REQUIREMENTS.md §3 item 16,
 * §6 item 10): the topbar read-back entry next to the paste button.
 * One click copies the active key's self-contained contract-3 document
 * to the clipboard; the privacy note (D59) lives in the button title.
 *
 * The clipboard assertions follow copy.spec: Chromium reads the real
 * clipboard (granted), WebKit captures the app's writeText via the hook.
 */

import { test, expect } from '@playwright/test';
import { StagePage } from './pages/stage.page';
import { openApp, readClipboard, grantClipboard, installClipboardHook, waitForStartScreen } from './helpers';

const DECK = 'https://archidekt.com/decks/test-deck';

/** The mtg top-level schema order (§6 item 10) — geschenke swaps deck→given. */
function schemaOrder(basisKey: 'deck' | 'given'): string[] {
  return [
    'contract',
    'family',
    'feature',
    'key',
    'groupContext',
    'instructions',
    'unswiped',
    'swiped',
    'liked',
    'disliked',
    basisKey,
  ];
}

test.describe('Agent brief button', () => {
  test('mtg: the brief carries the live swipe state and the full schema', async ({ page, context }) => {
    await grantClipboard(context);
    if (test.info().project.name === 'webkit') await installClipboardHook(page);
    await openApp(page, 'mtg-cards');

    const briefBtn = page.locator('[data-brief]');
    // Next to the paste entry (D65), with the privacy note as title (D59).
    await expect(briefBtn).toHaveAttribute('title', /sharing it actively/);
    expect(
      await briefBtn.evaluate((el) => el.previousElementSibling?.hasAttribute('data-paste')),
    ).toBe(true);

    // One like + one nope: liked/disliked/swiped all fill (the formulas
    // of §6 item 10), the button settles once the fly-offs are done.
    const stage = new StagePage(page);
    await stage.like();
    await expect(stage.progressLabel).toHaveText('1 / 8 cards');
    await stage.nope();
    await expect(stage.progressLabel).toHaveText('2 / 8 cards');
    await expect(briefBtn).toBeEnabled();

    await briefBtn.click();
    await expect(page.locator('.toast.show')).toContainText('Brief copied');

    const brief = JSON.parse(await readClipboard(page));
    expect(Object.keys(brief)).toEqual(schemaOrder('deck'));
    expect(brief.contract).toBe(3);
    expect(brief.family).toBe('mtg');
    expect(brief.feature).toBe('cards');
    expect(brief.key).toBe(DECK);
    expect(brief.groupContext).toBeNull(); // no note stored for the fixture key
    expect(typeof brief.instructions).toBe('string');
    expect(brief.instructions.length).toBeGreaterThan(1000);
    // Like Sol Ring, nope Counterspell — the rest waits.
    expect(brief.liked).toEqual(['Sol Ring']);
    expect(brief.disliked).toEqual(['Counterspell']);
    expect(brief.swiped).toEqual(['Sol Ring', 'Counterspell']);
    expect(brief.unswiped).toEqual([
      'Lightning Bolt',
      'Birds of Paradise',
      'Thought Erasure',
      'Path to Exile',
      'Rhystic Study',
      'Swords to Plowshares',
    ]);
    expect(brief.deck).toEqual(['Mountain', 'Forest', 'Island', 'Plains', 'Swamp']);
    // Privacy (D59): no meta anywhere in the top-level schema.
    expect(brief.meta).toBeUndefined();
    expect(brief.budget).toBeUndefined();
    // The dedup basis is exclusive — an mtg brief never carries `given`.
    expect(brief.given).toBeUndefined();
  });

  test('geschenke: the brief copies unswiped with feature null and the given list', async ({ page, context }) => {
    await grantClipboard(context);
    if (test.info().project.name === 'webkit') await installClipboardHook(page);
    await openApp(page, 'geschenke');

    await page.locator('[data-brief]').click();
    await expect(page.locator('.toast.show')).toContainText('Brief kopiert');

    const brief = JSON.parse(await readClipboard(page));
    expect(Object.keys(brief)).toEqual(schemaOrder('given'));
    expect(brief.family).toBe('geschenke');
    expect(brief.feature).toBeNull(); // the family has no knob
    expect(brief.key).toBe('oma-erika');
    expect(brief.groupContext).toBeNull();
    expect(brief.unswiped).toEqual([
      { name: 'Puzzle', description: '1000 Teile, Landschaft' },
      { name: 'Wolldecke', description: 'Handgemacht, warm' },
      { name: 'Grüner Tee', description: 'Lossen Blatttee' },
      { name: 'Fotobuch', description: 'Familiendie 2026' },
    ]);
    expect(brief.swiped).toEqual([]);
    expect(brief.liked).toEqual([]);
    expect(brief.disliked).toEqual([]);
    expect(brief.given).toEqual([{ name: 'Buch' }]);
    expect(brief.deck).toBeUndefined(); // never both basis keys
  });

  test('the start screen carries no brief button (no active key)', async ({ page }) => {
    // Fresh context → the how-to card (D73/D64); without a key there is
    // no brief to copy, so the topbar shows no entry (§3 item 16).
    await page.goto('/');
    await waitForStartScreen(page);
    await expect(page.locator('[data-brief]')).toHaveCount(0);
  });
});
