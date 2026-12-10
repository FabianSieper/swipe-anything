/**
 * E2E tests — the agent brief button (REQUIREMENTS.md §3 item 15,
 * §6 item 5): the topbar read-back entry next to the paste button.
 * One click copies the active key's self-contained contract-4 document
 * to the clipboard; the privacy note (D59) lives in the button title.
 *
 * R7 (D60): the family/feature fields and the deck/given dedup basis are
 * GONE — the brief is {contract, key, groupContext, instructions,
 * unswiped, swiped, liked, disliked} and nothing else.
 *
 * The clipboard assertions follow copy.spec: Chromium reads the real
 * clipboard (granted), WebKit captures the app's writeText via the hook.
 */

import { test, expect } from '@playwright/test';
import { StagePage } from './pages/stage.page';
import {
  openApp,
  readClipboard,
  grantClipboard,
  installClipboardHook,
  injectPool,
  waitForStartScreen,
} from './helpers';

test.describe('Agent brief button', () => {
  test('the brief carries the live swipe state and the contract-4 schema', async ({
    page,
    context,
  }) => {
    await grantClipboard(context);
    // WebKit has no clipboard-read permission — capture the app's writes.
    if (test.info().project.name === 'webkit') await installClipboardHook(page);
    await openApp(page); // movie-nights: Interstellar, Whiplash, Past Lives

    const briefBtn = page.locator('[data-brief]');
    // Next to the paste entry (D65), with the privacy note as title (D59).
    await expect(briefBtn).toHaveAttribute('title', /sharing it actively/);
    expect(
      await briefBtn.evaluate((el) => el.previousElementSibling?.hasAttribute('data-paste')),
    ).toBe(true);

    // One like + one nope: liked/disliked/swiped all fill (the formulas
    // of §6 item 5), the button settles once the fly-offs are done.
    const stage = new StagePage(page);
    await stage.like();
    await expect(stage.progressLabel).toHaveText('1 / 3 items');
    await expect(stage.nopeButton).toBeEnabled(); // the fly-off settled
    await stage.nope();
    await expect(stage.progressLabel).toHaveText('2 / 3 items');
    await expect(briefBtn).toBeEnabled();

    await briefBtn.click();
    await expect(page.locator('.toast.show')).toHaveText(
      'Copied for your agent — the group context + swipe state are in the clipboard',
    );

    const brief = JSON.parse(await readClipboard(page));
    // The contract-4 field order (brief.ts) — nothing else rides along.
    expect(Object.keys(brief)).toEqual([
      'contract',
      'key',
      'groupContext',
      'instructions',
      'unswiped',
      'swiped',
      'liked',
      'disliked',
    ]);
    expect(brief.contract).toBe(4);
    expect(brief.key).toBe('movie-nights');
    expect(brief.groupContext).toBe('Movie night with Leo'); // the fixture note
    // The full agent guide rides along — self-contained for the agent.
    expect(brief.instructions).toContain('contract 4');
    // Like Interstellar, nope Whiplash — Past Lives waits.
    expect(brief.liked).toEqual([{ name: 'Interstellar', description: 'Sci-Fi, 169 min' }]);
    expect(brief.disliked).toEqual([{ name: 'Whiplash', description: 'Jazz-Drama, 106 min' }]);
    expect(brief.swiped).toEqual([
      { name: 'Interstellar', description: 'Sci-Fi, 169 min' },
      { name: 'Whiplash', description: 'Jazz-Drama, 106 min' },
    ]);
    expect(brief.unswiped).toEqual([{ name: 'Past Lives', description: 'Drama, 105 min' }]);
    // Contract-4 (D60): no family/feature relics, no basis lists, no meta.
    expect(brief.family).toBeUndefined();
    expect(brief.feature).toBeUndefined();
    expect(brief.deck).toBeUndefined();
    expect(brief.given).toBeUndefined();
    expect(brief.meta).toBeUndefined();
  });

  test('groupContext is null when the group carries no note', async ({ page, context }) => {
    await grantClipboard(context);
    if (test.info().project.name === 'webkit') await installClipboardHook(page);
    await openApp(page);

    // A second group WITHOUT a note: the injection writes the pool only
    // (groupContext stays unset for the key).
    await injectPool(page, {
      key: 'no-note',
      items: [{ name: 'Solo', description: 'Keine Notiz' }],
    });
    await page.reload();
    // Data exists → the start screen dismisses itself; three candidates now.
    await expect(page.locator('.mode-select')).toBeHidden({ timeout: 15_000 });
    await expect(page.locator('.progress-label')).toHaveText(/\/ [1-9]/, { timeout: 15_000 });
    await page.locator('.picker-btn').click();
    await page.locator('.picker-menu-item').filter({ hasText: 'no-note' }).first().click();
    await expect(page.locator('.picker-btn .picker-btn-name')).toHaveText('no-note');

    await page.locator('[data-brief]').click();
    await expect(page.locator('.toast.show')).toContainText('Copied for your agent');

    const brief = JSON.parse(await readClipboard(page));
    expect(brief.key).toBe('no-note');
    expect(brief.groupContext).toBeNull(); // no note stored for the key
    expect(brief.unswiped).toEqual([{ name: 'Solo', description: 'Keine Notiz' }]);
    expect(brief.swiped).toEqual([]);
    expect(brief.liked).toEqual([]);
    expect(brief.disliked).toEqual([]);
  });

  test('the start screen carries no brief button (no active key)', async ({ page }) => {
    // Fresh context → the how-to card (D73); without a key there is
    // no brief to copy, so the topbar shows no entry (§3 item 15).
    await page.goto('/');
    await waitForStartScreen(page);
    await expect(page.locator('[data-brief]')).toHaveCount(0);
  });
});