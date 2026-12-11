/**
 * E2E tests — the paste modal (contract 4, REQUIREMENTS §6 item 4; R7
 * D86/D89): the topbar fill entry's dialog semantics, the live import
 * flow (inline result, append + dedup, key switch — no reload, D61),
 * the error reporting per error code, the frozen-clock busy gate (K2.5),
 * the picker's «new group» entry (D80c) and the brief copy button (D100).
 *
 * No locale pinning: R7 (D89) made the app English-only — the modal
 * strings come from one static table, whatever the browser language.
 *
 * The clipboard assertions follow copy.spec/brief.spec: Chromium reads
 * the real clipboard (granted), WebKit captures the app's writeText via
 * the hook (helpers).
 */

import { test, expect, Page, BrowserContext } from '@playwright/test';
import {
  openApp,
  readSection,
  readClipboard,
  grantClipboard,
  installClipboardHook,
} from './helpers';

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
    // the cycle is textarea → copy-brief → close → textarea (Tab never
    // escapes). The brief copy (D100) joins the cycle as a focusable.
    await page.keyboard.press('Tab');
    await expect.poll(activeClass(page)).toContain('paste-copy');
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

    // Inline result + the textarea cleared for the next paste of a batch.
    await expect(page.locator('.paste-result')).toHaveText('Added: 2');
    await expect(page.locator('.paste-input')).toHaveValue('');
    // The dialog stays open for the next paste (REQUIREMENTS §6 item 4).
    await expect(page.locator('.paste-modal.open')).toBeVisible();

    // No reload happened (the marker survived) and the session grew.
    const survived = await page.evaluate(
      () => (window as unknown as { __noReload?: boolean }).__noReload === true,
    );
    expect(survived).toBe(true);
    await expect(page.locator('.progress-label')).toHaveText('0 / 5 items');

    // The appended items land BEHIND the existing ones (append-only, D46).
    await page.keyboard.press('Escape');
    await expect(page.locator('.card.top .card-name')).toHaveText('Interstellar');
  });

  test('an import dedupes against the existing pool and reports skipped items', async ({
    page,
  }) => {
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
    await expect(page.locator('.paste-result')).toHaveText('Added: 1, skipped: 1');

    // The stored list kept its order and grew by the new item only
    // (append-only merge, dedup scope is current[key], D46).
    await page.keyboard.press('Escape');
    const current = (await readSection(page, 'current')) ?? {};
    expect(current['movie-nights']).toEqual([
      { name: 'Interstellar', description: 'Sci-Fi, 169 min' },
      { name: 'Whiplash', description: 'Jazz-Drama, 106 min' },
      { name: 'Past Lives', description: 'Drama, 105 min' },
      { name: 'Tasse' },
    ]);
    await expect(page.locator('.progress-label')).toHaveText('0 / 4 items');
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
    await expect(page.locator('.paste-result')).toHaveText('Added: 2');

    // The view switched to the imported key — without a reload (D61):
    // the picker chip, the session and the stage all show the new group.
    await page.keyboard.press('Escape');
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
    await expect(page.locator('.paste-result')).toHaveText('Added: 1');

    await page.keyboard.press('Escape');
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

  test('the Export button hands the agent brief from inside the dialog (D100)', async ({
    page,
    context,
  }) => {
    await grantClipboard(context);
    // WebKit has no clipboard-read permission — capture the app's writes.
    if (test.info().project.name === 'webkit') await installClipboardHook(page);
    await openApp(page); // movie-nights: Interstellar, Whiplash, Past Lives + note

    await page.locator('[data-paste]').click();
    const copyBtn = page.locator('[data-copy-brief]');
    await expect(copyBtn).toBeVisible();
    await expect(copyBtn).toHaveText('Export');
    // The title carries the privacy note (D59), like the topbar entry's.
    await expect(copyBtn).toHaveAttribute('title', /sharing it actively/);

    await copyBtn.click();
    // The toast confirms — the data service owns the feedback (same string
    // as the topbar brief button); it rides over the modal (z-index 70).
    await expect(page.locator('.toast.show')).toContainText('Copied for your agent');

    const brief = JSON.parse(await readClipboard(page));
    // The same contract-4 document the topbar brief copies — no second
    // composition (D100 reuse); brief.spec pins the full shape, so here the
    // key fields prove the LIVE group's context rode along.
    expect(brief.contract).toBe(4);
    expect(brief.key).toBe('movie-nights');
    expect(brief.groupContext).toBe('Movie night with Leo'); // the fixture note
  });

  test('the create-group frame carries the brief copy button too (D100)', async ({ page }) => {
    await openApp(page); // two fixture groups → the picker renders
    await page.locator('.picker-btn').click();
    await page.locator('.picker-menu-new').click();
    await expect(page.locator('.paste-modal')).toHaveClass(/open/);
    await expect(page.locator('.paste-title')).toHaveText('Create a new group');

    // The active group's brief is still copyable from this frame — the gate
    // is the active key (the topbar entry's key gate); the new group does
    // not exist yet, so there is nothing of its own to hand over.
    await expect(page.locator('[data-copy-brief]')).toBeVisible();
  });
});