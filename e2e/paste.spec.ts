/**
 * E2E tests — the paste modal (contract 4, REQUIREMENTS §6 item 4; R7
 * D86/D89): the topbar fill entry's dialog semantics, the live import
 * flow (append + dedup, key switch — no reload, D61), the error
 * reporting per error code, the frozen-clock busy gate (K2.5), the
 * picker's «new group» entry (D80c), the dialog's dismissal +
 * Ask-ChatGPT jump (D101) and the delayed navigation behind the toast's
 * progress bar (D104). Since D105/D106 the drained state opens the
 * dialog BY ITSELF and a successful import CLOSES it instantly — the
 * inline result survives only on the no-op/error paths.
 *
 * No locale pinning: R7 (D89) made the app English-only — the modal
 * strings come from one static table, whatever the browser language.
 *
 * The clipboard assertions follow copy.spec/brief.spec: Chromium reads
 * the real clipboard (granted), WebKit captures the app's writeText via
 * the hook (helpers).
 */

import { test, expect, Page } from '@playwright/test';
import { StagePage } from './pages/stage.page';
import {
  openApp,
  readSection,
  readClipboard,
  grantClipboard,
  installClipboardHook,
  clickJump,
} from './helpers';

/** The jump-success toast copy (D104 — one string, pinned everywhere). */
const JUMP_TOAST = 'Prompt copied — paste into ChatGPT and tell it what you\'d like to swipe';

/** A contract-4 payload as an agent would produce it (new key by default). */
function payload(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    contract: 4,
    key: 'paste-probe',
    items: [{ name: 'Kerze' }],
    ...overrides,
  });
}

/** The class of the focused element (focus-trap assertions). */
function activeClass(page: Page): () => Promise<string> {
  return () => page.evaluate(() => (document.activeElement?.className ?? '').toString());
}

test.describe('Paste modal', () => {
  test('the paste button opens an accessible dialog; Escape closes it', async ({ page }) => {
    await openApp(page);
    await page.locator('[data-paste]').click();

    const modal = page.locator('.paste-modal');
    const dialog = page.locator('.paste-card[role="dialog"]');
    await expect(modal).toHaveClass(/open/);
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    await expect(dialog).toHaveAttribute('aria-labelledby', 'paste-modal-title');

    // The append frame's strings (D89 — one English table). The
    // placeholder tells the user to paste (D92) — no contract
    // shape to fill in.
    await expect(page.locator('.paste-title')).toHaveText('Add suggestions');
    await expect(page.locator('.paste-input')).toHaveAttribute(
      'placeholder',
      'Paste the JSON from your agent here — it imports automatically',
    );
    await expect(page.locator('.paste-insert')).toHaveText('Add');

    // Focus lands in the textarea (the dialog owns the keyboard).
    await expect.poll(activeClass(page)).toContain('paste-input');
    // The shell behind is inert — Tab/AT cannot reach background controls.
    await expect(page.locator('.app-content')).toHaveAttribute('inert', '');

    // Focus trap: with an empty textarea the insert button is disabled, so
    // the cycle is textarea → ask-chatgpt → close → textarea (Tab never
    // escapes). The Ask-ChatGPT anchor (D101) joins the cycle as a
    // focusable; the close button sits first in DOM, so Shift+Tab from the
    // textarea wraps straight to it.
    await page.keyboard.press('Tab');
    await expect.poll(activeClass(page)).toContain('paste-ask');
    await page.keyboard.press('Tab');
    await expect.poll(activeClass(page)).toContain('paste-close');
    await page.keyboard.press('Tab');
    await expect.poll(activeClass(page)).toContain('paste-input');

    // Escape closes; the shell wakes up and focus returns to the trigger.
    await page.keyboard.press('Escape');
    await expect(modal).not.toHaveClass(/open/);
    await expect(page.locator('.app-content')).not.toHaveAttribute('inert', '');
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.hasAttribute('data-paste')))
      .toBe(true);
  });

  test('global shortcuts stand down while the modal is open', async ({ page }) => {
    await openApp(page);
    const firstName = (await page.locator('.card.top .card-name').textContent()) ?? '';
    expect(firstName).not.toBe('');

    await page.locator('[data-paste]').click();
    await expect(page.locator('.paste-modal.open')).toBeVisible();

    // Arrows do not swipe while the dialog owns the keyboard.
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('.card.top .card-name')).toHaveText(firstName);

    // Typing reaches the textarea; Space types a space instead of zooming.
    await page.keyboard.type('x y');
    await page.keyboard.press('Space');
    await expect(page.locator('.paste-input')).toHaveValue('x y ');
    await expect(page.locator('.zoom.open')).toHaveCount(0);

    // The shortcuts work again once the dialog is gone.
    await page.keyboard.press('Escape');
    await expect(page.locator('.paste-modal')).not.toHaveClass(/open/);
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.card.top .card-name')).not.toHaveText(firstName);
  });

  test('a valid payload lands live — the progress grows without a reload', async ({ page }) => {
    await openApp(page);
    // The active fixture group «movie-nights» carries 3 items.
    await expect(page.locator('.progress-label')).toHaveText('0 / 3 items');

    // A marker that survives only WITHOUT a reload: the import must land
    // in the running session (D61), never re-boot the app.
    await page.evaluate(() => {
      (window as unknown as { __noReload?: boolean }).__noReload = true;
    });

    // Appending to the ACTIVE key: the session grows live, no reload.
    await page.locator('[data-paste]').click();
    await page.locator('.paste-input').fill(
      payload({
        key: 'movie-nights',
        items: [
          { name: 'Arrival', description: 'Sci-Fi, 116 min' },
          { name: 'Dune', description: 'Sci-Fi, 155 min' },
        ],
      }),
    );
    await page.locator('.paste-insert').click();

    // Success auto-closes the dialog (D106): the cards appearing on the
    // stack ARE the feedback — no inline result, no dwell.
    await expect(page.locator('.paste-modal')).not.toHaveClass(/open/);

    // No reload happened (the marker survived) and the session grew.
    const survived = await page.evaluate(
      () => (window as unknown as { __noReload?: boolean }).__noReload === true,
    );
    expect(survived).toBe(true);
    await expect(page.locator('.progress-label')).toHaveText('0 / 5 items');

    // The appended items land BEHIND the existing ones (append-only, D46).
    await expect(page.locator('.card.top .card-name')).toHaveText('Interstellar');
  });

  test('an import dedupes against the existing pool', async ({ page }) => {
    await openApp(page); // movie-nights: Interstellar, Whiplash, Past Lives

    await page.locator('[data-paste]').click();
    await page.locator('.paste-input').fill(
      payload({
        key: 'movie-nights',
        items: [
          { name: 'Interstellar' }, // dupe of the existing item → skipped
          { name: 'Tasse' }, // new → appended
        ],
      }),
    );
    await page.locator('.paste-insert').click();

    // The import succeeded → the dialog auto-closes (D106); the
    // 'Added: 1, skipped: 1' line stays invisible — the merged list is
    // the proof.
    await expect(page.locator('.paste-modal')).not.toHaveClass(/open/);

    // The stored list kept its order and grew by the new item only
    // (append-only merge, dedup scope is current[key], D46).
    const current = (await readSection(page, 'current')) ?? {};
    expect(current['movie-nights']).toEqual([
      { name: 'Interstellar', description: 'Sci-Fi, 169 min' },
      { name: 'Whiplash', description: 'Jazz-Drama, 106 min' },
      { name: 'Past Lives', description: 'Drama, 105 min' },
      { name: 'Tasse' },
    ]);
    await expect(page.locator('.progress-label')).toHaveText('0 / 4 items');
  });

  test('re-importing a swiped item lands in the pool but not the session (D46 honesty)', async ({
    page,
  }) => {
    await openApp(page); // movie-nights: Interstellar, Whiplash, Past Lives

    // Swipe the top card (Interstellar) out of the pool.
    await page.keyboard.press('ArrowRight');
    const stage = new StagePage(page);
    await expect(stage.progressLabel).toHaveText('1 / 3 items', { timeout: 5_000 });
    // Wait out the fly-off so the import isn't refused by the busy gate.
    await expect(stage.undoButton).toBeEnabled({ timeout: 5_000 });

    await page.locator('[data-paste]').click();
    await page.locator('.paste-input').fill(
      payload({
        key: 'movie-nights',
        items: [{ name: 'Interstellar' }], // the item just swiped
      }),
    );
    await page.locator('.paste-insert').click();
    // The import counts as a success (imported > 0) → the dialog closes
    // (D106) and the honesty line stays invisible. The proof is the state:
    // the item lands in current[key] but stays out of the session (D46) —
    // the session rebuild excludes the swiped identity, so the progress
    // counts the REMAINING pool (0 / 2) while the section keeps all three.
    await expect(page.locator('.paste-modal')).not.toHaveClass(/open/);
    await expect(stage.progressLabel).toHaveText('0 / 2 items');
    await expect(page.locator('.card.top .card-name')).toHaveText('Whiplash');
    const current = (await readSection(page, 'current')) ?? {};
    expect((current['movie-nights'] as Array<{ name: string }> | undefined)?.map((i) => i.name))
      .toEqual(['Whiplash', 'Past Lives', 'Interstellar']);
  });

  test('a payload with a new key switches the view to the imported group', async ({ page }) => {
    await openApp(page);
    await expect(page.locator('.picker-btn .picker-btn-name')).toHaveText('movie-nights');

    await page.locator('[data-paste]').click();
    await page.locator('.paste-input').fill(
      payload({
        key: 'board-games',
        items: [{ name: 'Catan' }, { name: 'Carcassonne' }],
      }),
    );
    await page.locator('.paste-insert').click();

    // Success auto-closes the dialog (D106) — the switched view is the
    // feedback. The view switched to the imported key without a reload
    // (D61): the picker chip, the session and the stage all show the new
    // group.
    await expect(page.locator('.paste-modal')).not.toHaveClass(/open/);
    await expect(page.locator('.picker-btn .picker-btn-name')).toHaveText('board-games');
    await expect(page.locator('.progress-label')).toHaveText('0 / 2 items');
    await expect(page.locator('.card.top .card-name')).toHaveText('Catan');
  });

  test('rejected pastes report the error inline and keep the text', async ({ page }) => {
    await openApp(page);
    await page.locator('[data-paste]').click();

    const input = page.locator('.paste-input');
    const result = page.locator('.paste-result');

    // No JSON at all.
    await input.fill('this is not a payload');
    await page.locator('.paste-insert').click();
    await expect(result).toHaveText('Could not find readable JSON in this paste.');
    await expect(result).toHaveClass(/error/);

    // A stale contract version — the agent followed an old guide.
    await input.fill(payload({ contract: 3 }));
    await page.locator('.paste-insert').click();
    await expect(result).toHaveText(
      'That JSON is not in the format the app expects — copy the instructions to your agent again and ask for a fresh payload.',
    );

    // Forbidden fields — ONE error for all five (N11). The dialog reopens
    // per field: the outcome clears on open, so every assertion proves
    // THIS payload's result. The text stays so the payload can be fixed.
    for (const field of ['family', 'feature', 'deck', 'given', 'meta']) {
      await page.keyboard.press('Escape');
      await page.locator('[data-paste]').click();
      await input.fill(payload({ [field]: {} }));
      await page.locator('.paste-insert').click();
      await expect(result).toHaveText(
        'That JSON contains fields from an older version of the app (family, feature, deck, given, meta) — ask your agent for a fresh payload.',
      );
      await expect(input).not.toHaveValue(''); // a success would clear it
    }

    // Too large — the byte cap fires on the RAW text before any parsing
    // (D76a), so a megabyte of filler never reaches JSON.parse.
    await page.keyboard.press('Escape');
    await page.locator('[data-paste]').click();
    await input.fill(payload() + 'x'.repeat(1_000_000));
    await page.locator('.paste-insert').click();
    await expect(result).toHaveText('This paste is too large (max ~1 MB).');
  });

  test('fences and prose around the JSON are tolerated', async ({ page }) => {
    await openApp(page);
    await page.locator('[data-paste]').click();
    // Agents copy payloads out of chat prose and code fences (challenge #4).
    await page.locator('.paste-input').fill(
      'Sure — here is the payload you asked for:\n\n' +
        '```json\n' +
        payload({ key: 'fence-probe', items: [{ name: 'Gegengift' }] }) +
        '\n```\n\nHope it helps!',
    );
    await page.locator('.paste-insert').click();
    // Success auto-closes the dialog (D106); the new group's chip is the
    // proof the fenced payload landed.
    await expect(page.locator('.paste-modal')).not.toHaveClass(/open/);
    await expect(page.locator('.picker-btn .picker-btn-name')).toHaveText('fence-probe');
  });

  test('an import while a fly-off is settling is refused (busy gate, K2.5)', async ({ page }) => {
    await openApp(page);

    // Freeze the clock so the swipe's 340 ms settle timer cannot fire:
    // `animating` stays true and the gate has to refuse the import. The
    // pause target is a safe future instant (the idle app has no timers).
    await page.clock.install();
    await page.clock.pauseAt(Date.now() + 60_000);

    // Synthetic clicks (no actionability wait under the frozen clock):
    // the swipe starts, and the paste entry is NOT disabled mid-fly-off.
    await page.evaluate(() => (document.querySelector('.act.like') as HTMLButtonElement).click());
    await expect(page.locator('.progress-label')).toHaveText('1 / 3 items');
    await expect(page.locator('.act.like')).toBeDisabled(); // frozen settle
    await page.evaluate(() => (document.querySelector('[data-paste]') as HTMLElement).click());

    await page.locator('.paste-input').fill(
      payload({ key: 'movie-nights', items: [{ name: 'Arrival' }] }),
    );
    await page.locator('.paste-insert').click();
    await expect(page.locator('.paste-result')).toHaveText(
      'The app is busy — a swipe or a load is still settling. Please try again in a moment.',
    );
    // Nothing landed while busy — the pool is untouched.
    await expect(page.locator('.progress-label')).toHaveText('1 / 3 items');

    // Release the frozen clock: the fly-off settles and the app recovers.
    await page.clock.resume();
    await expect(page.locator('.act.like')).toBeEnabled();
  });

  test("the picker's «New group» entry opens the create-group frame", async ({ page }) => {
    await openApp(page); // two fixture groups → the picker renders
    await page.locator('.picker-btn').click();
    await expect(page.locator('.picker-menu.open')).toBeVisible();
    await expect(page.locator('.picker-menu-new')).toContainText('New group');

    await page.locator('.picker-menu-new').click();

    // The menu closes; the dialog opens in its create-group frame (D80c) —
    // its own title, the shared placeholder/buttons/outcome.
    await expect(page.locator('.picker-menu.open')).toHaveCount(0);
    await expect(page.locator('.paste-modal')).toHaveClass(/open/);
    await expect(page.locator('.paste-title')).toHaveText('Create a new group');

    // Escape closes; focus returns to the picker chip the entry lives
    // behind (not the topbar paste button).
    await page.keyboard.press('Escape');
    await expect(page.locator('.paste-modal')).not.toHaveClass(/open/);
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.classList.contains('picker-btn')))
      .toBe(true);
  });

  test('the close button sits at the card\'s top-right corner and closes the dialog (D101)', async ({
    page,
  }) => {
    await openApp(page);
    await page.locator('[data-paste]').click();
    await expect(page.locator('.paste-modal')).toHaveClass(/open/);

    // The visible exit sits at the card's top-right corner (D101 — like the
    // zoom overlay's exit), not in the action row: near the top edge and
    // near the right edge of the card.
    const card = await page.locator('.paste-card').boundingBox();
    const close = await page.locator('.paste-close').boundingBox();
    expect(card).not.toBeNull();
    expect(close).not.toBeNull();
    expect(close!.y - card!.y).toBeLessThan(24);
    expect(card!.x + card!.width - (close!.x + close!.width)).toBeLessThan(24);

    await page.locator('.paste-close').click();
    await expect(page.locator('.paste-modal')).not.toHaveClass(/open/);
  });

  test('a backdrop click closes the dialog (D101)', async ({ page }) => {
    await openApp(page);
    await page.locator('[data-paste]').click();
    await expect(page.locator('.paste-modal')).toHaveClass(/open/);

    // The backdrop fills the screen under the card; a click away from the
    // card (top-left corner) lands on it and closes the dialog — the card
    // itself sits above it, so its own clicks never reach the backdrop.
    await page.locator('.paste-backdrop').click({ position: { x: 4, y: 4 } });
    await expect(page.locator('.paste-modal')).not.toHaveClass(/open/);
  });

  test('the append frame\'s Ask-ChatGPT jump carries the active group\'s context (D101)', async ({
    page,
    context,
  }) => {
    await grantClipboard(context);
    // WebKit has no clipboard-read permission — capture the app's writes.
    if (test.info().project.name === 'webkit') await installClipboardHook(page);
    await openApp(page); // movie-nights: Interstellar, Whiplash, Past Lives + note

    await page.locator('[data-paste]').click();
    const anchor = page.locator('.paste-card [data-chatgpt="group"]');
    // The jump's shape pins (D98): bare chatgpt.com, new tab, noopener. The
    // append jump is live here — the active key exists with a non-empty pool.
    await expect(anchor).toHaveAttribute('href', 'https://chatgpt.com/');
    await expect(anchor).toHaveAttribute('target', '_blank');
    await expect(anchor).toHaveAttribute('rel', /noopener/);
    await expect(anchor).not.toHaveAttribute('aria-disabled', 'true');

    await clickJump(page, context, anchor);

    // D103 reversal (D104): the anchor stays idle — the sticky confirmation
    // is gone; the perceived hand-off lives in the toast's progress bar (the
    // dedicated D104 tests below pin it). The data-chatgpt variant pin rides
    // on the same anchor.
    await expect(anchor).not.toHaveClass(/confirmed/);
    await expect(anchor).toContainText('Ask ChatGPT');
    await expect(anchor).toHaveAttribute('data-chatgpt', 'group');

    await expect(page.locator('.toast.show')).toHaveText(JUMP_TOAST);
    const clipboardText = await readClipboard(page);
    // The guide rides byte for byte (P1) ...
    expect(clipboardText.startsWith('# swipe-anything — agent guide')).toBe(true);
    // ... the active key + the group's current items ride under the group
    // heading (D101) — the agent can propose more for THIS group.
    expect(clipboardText).toContain('Group key: movie-nights');
    expect(clipboardText).toContain("The group's items:");
    expect(clipboardText).toContain('Interstellar');
    expect(clipboardText).toContain('Whiplash');
    expect(clipboardText).toContain('Past Lives');
    // The group note stays brief-only (P3) — it never surfaces here.
    expect(clipboardText).not.toContain('Movie night with Leo');
  });

  test('the create-group frame\'s Ask-ChatGPT jump carries the fresh-group prompt (D101)', async ({
    page,
    context,
  }) => {
    await grantClipboard(context);
    if (test.info().project.name === 'webkit') await installClipboardHook(page);
    await openApp(page); // two fixture groups → the picker renders
    await page.locator('.picker-btn').click();
    await page.locator('.picker-menu-new').click();
    await expect(page.locator('.paste-modal')).toHaveClass(/open/);
    await expect(page.locator('.paste-title')).toHaveText('Create a new group');

    const anchor = page.locator('.paste-card [data-chatgpt="new-group"]');
    // Always live: nothing of the new group exists to ride along.
    await expect(anchor).not.toHaveAttribute('aria-disabled', 'true');

    await clickJump(page, context, anchor);

    await expect(page.locator('.toast.show')).toHaveText(JUMP_TOAST);
    const clipboardText = await readClipboard(page);
    // The fresh-group framing (D99) is present ...
    expect(clipboardText).toContain('I want to create a new group');
    // ... and there is NO item section (P4): the append frame's context
    // heading and key never bleed into the create-group frame's prompt.
    expect(clipboardText).not.toContain('## Context from the app');
    expect(clipboardText).not.toContain('Group key:');
  });

  test('the append jump adapts when the pool is empty — drained (D102)', async ({
    page,
    context,
  }) => {
    await grantClipboard(context);
    if (test.info().project.name === 'webkit') await installClipboardHook(page);
    await openApp(page); // movie-nights: Interstellar, Whiplash, Past Lives + note

    // Empty the current pool: like all three fixture items. The session
    // exhausts → the drained state opens the refill dialog BY ITSELF
    // (D105 — the empty state's own button would be one redundant click).
    const stage = new StagePage(page);
    await stage.like();
    await expect(stage.likeButton).toBeEnabled(); // the fly-off settled
    await stage.like();
    await expect(stage.likeButton).toBeEnabled();
    await stage.like();
    await expect(page.locator('.empty')).toBeVisible();

    // The dialog is already open when the test reaches it — no click on
    // the empty state's button needed.
    await expect(page.locator('.paste-modal')).toHaveClass(/open/);
    const anchor = page.locator('.paste-card [data-chatgpt="drained"]');
    // The append jump never stands down (D102) — it adapts: the exhausted
    // pool emits the drained prompt. The anchor is always live; the
    // aria-disabled stand-in is gone entirely.
    await expect(anchor).not.toHaveAttribute('aria-disabled');

    await clickJump(page, context, anchor);

    await expect(page.locator('.toast.show')).toHaveText(JUMP_TOAST);
    const clipboardText = await readClipboard(page);
    // The guide rides byte for byte (P1) ...
    expect(clipboardText.startsWith('# swipe-anything — agent guide')).toBe(true);
    // ... the active key + the exhaustion note ride along, then the swiped
    // list (what the agent must not repeat) and the liked subset with the
    // orientation hint (D102).
    expect(clipboardText).toContain('Group key: movie-nights');
    expect(clipboardText).toContain('The group has been swiped through completely');
    expect(clipboardText).toContain("The user's swiped items:");
    expect(clipboardText).toContain('Interstellar');
    expect(clipboardText).toContain('Whiplash');
    expect(clipboardText).toContain('Past Lives');
    expect(clipboardText).toContain("The user's liked items:");
    expect(clipboardText).toContain('orient future suggestions toward them');
    // The group heading never rides in — drained names its own sections.
    expect(clipboardText).not.toContain("The group's items:");
    // The group note stays brief-only (P3) — it never surfaces here.
    expect(clipboardText).not.toContain('Movie night with Leo');
  });

  test('the jump delays the tab behind the toast\'s progress bar (D104)', async ({
    page,
    context,
  }) => {
    await grantClipboard(context);
    if (test.info().project.name === 'webkit') await installClipboardHook(page);
    await openApp(page); // movie-nights: Interstellar, Whiplash, Past Lives

    await page.locator('[data-paste]').click();
    const anchor = page.locator('.paste-card [data-chatgpt="group"]');

    // Hermetic like clickJump — but WITHOUT clickJump: the toast/bar pins
    // must land DURING the delay, before the popup arrives.
    await context.route(/chatgpt\.com/, (route) => route.abort());
    const popup = context.waitForEvent('page');

    const clickedAt = Date.now();
    await anchor.click();

    // The toast appears at once — carrying the fill bar (D104) ...
    await expect(page.locator('.toast.show')).toHaveText(JUMP_TOAST);
    await expect(page.locator('.toast-progress')).toBeVisible();
    // ... and the anchor stays idle — D103's sticky confirmation is gone.
    await expect(anchor).not.toHaveClass(/confirmed/);
    await expect(anchor).toContainText('Ask ChatGPT');

    // The tab opens only after the delay (~2 s) — not instantly.
    const opened = await popup;
    // Timing pin: the perception window is real — the timer is the floor,
    // the click overhead only adds to it (1800 keeps the margin safe).
    expect(Date.now() - clickedAt).toBeGreaterThanOrEqual(1800);
    await opened.close().catch(() => {});
  });

  test('a re-click during the delay is ignored — one click produces one tab (D104)', async ({
    page,
    context,
  }) => {
    await grantClipboard(context);
    if (test.info().project.name === 'webkit') await installClipboardHook(page);
    await openApp(page);

    await page.locator('[data-paste]').click();
    const anchor = page.locator('.paste-card [data-chatgpt="group"]');

    await context.route(/chatgpt\.com/, (route) => route.abort());
    const popup = context.waitForEvent('page');

    await anchor.click();
    // Two more clicks WHILE the jump is pending — the guard must swallow
    // them: no second delayed open AND no native anchor navigation (the
    // re-click is fully ignored). The toast (z-index 70, bottom edge) sits
    // below the card, so the anchor stays clickable.
    await anchor.click();
    await anchor.click();

    const opened = await popup;
    // Exactly one tab: the main page + the single popup. A leaking re-click
    // would add its own tab through the anchor's native navigation.
    expect(context.pages().length).toBe(2);
    await opened.close().catch(() => {});
  });

  test('a pending jump outlives the close — the tab still opens (D104)', async ({
    page,
    context,
  }) => {
    await grantClipboard(context);
    if (test.info().project.name === 'webkit') await installClipboardHook(page);
    await openApp(page);

    await page.locator('[data-paste]').click();
    const anchor = page.locator('.paste-card [data-chatgpt="group"]');

    await context.route(/chatgpt\.com/, (route) => route.abort());
    const popup = context.waitForEvent('page');

    await anchor.click();
    // Close mid-delay (Escape) — the modal is not @if-gated, so the timer
    // fires regardless: the intent was the jump, not the dialog.
    await page.keyboard.press('Escape');
    await expect(page.locator('.paste-modal')).not.toHaveClass(/open/);

    const opened = await popup; // the tab opens anyway
    await opened.close().catch(() => {});
  });

  test('a blocked popup falls back to a same-tab navigation (D104)', async ({
    page,
    context,
  }) => {
    await grantClipboard(context);
    if (test.info().project.name === 'webkit') await installClipboardHook(page);
    // Both engines return null even on success WITH noopener — so the
    // component drops noopener and reads the return value to detect a
    // block. This fork forces the null branch: no popup, same-tab nav.
    await page.addInitScript(() => {
      window.open = () => null;
    });
    await openApp(page);

    await page.locator('[data-paste]').click();
    const anchor = page.locator('.paste-card [data-chatgpt="group"]');

    // fulfill (NOT abort): the same-tab navigation must actually load so
    // the URL settles — abort would leave the frame stale.
    await context.route(/chatgpt\.com/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<!doctype html><title>ChatGPT</title>',
      }),
    );

    await anchor.click();
    await expect(page.locator('.toast-progress')).toBeVisible();
    // No popup event fires — the navigation happens in THIS tab after the
    // delay (~2 s), then the fulfilled page replaces the app.
    await expect(page).toHaveURL('https://chatgpt.com/', { timeout: 10_000 });
  });
});