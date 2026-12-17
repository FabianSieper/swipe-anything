/**
 * E2E tests — the first-visit start screen (REQUIREMENTS.md §2) and the
 * app's empty start (D73): with no item pool carrying a single item —
 * the fresh-start default since the seed removal — the start screen shows the
 * how-to card instead of category tiles (gone with the categories, D86).
 * The card carries the whole fill flow inline (R2b-3): a button that
 * copies the agent guide and a JSON field for the contract-4 payload. A
 * successful import dismisses the screen and lands on the imported pool
 * live (design §4.3); a rejected or no-op paste keeps the card and
 * reports inline. The how-to condition is a reactive derivation from the
 * real pools: emptying every pool — swipe history included (D95) —
 * brings the card back.
 *
 * Browser-only (R1b): the pools live in the browser database (IndexedDB) —
 * the tests empty/fill them via clearPools/injectPool, always AFTER the
 * first boot (the database must exist before the versionless helper open
 * would poison it, F2-B).
 *
 * Strings are the single English table (D89): the locale no longer shapes
 * the start card — the de-DE test below proves the card stays English in
 * a German browser.
 */

import { test, expect } from '@playwright/test';
import {
  clearPools,
  injectPool,
  readSection,
  waitForStartScreen,
  grantClipboard,
  installClipboardHook,
  readClipboard,
} from './helpers';

test.describe('First-visit how-to', () => {
  test('a fresh start shows the how-to card with its inline fill flow', async ({ page }) => {
    // The app starts EMPTY (D73 — no auto-seed): a fresh context lands on
    // the how-to card instead of the category tiles.
    await page.goto('/');
    await waitForStartScreen(page);
    const howto = page.locator('.howto-card');
    await expect(howto).toBeVisible();
    await expect(page.locator('.mode-option')).toHaveCount(0);
    // The card's title and the fill flow inline (R2b-3): the flow reads as
    // three numbered steps (D92), the copy button sits below the steps on
    // its own centred line (D93), then the JSON field — paste-only UX, no
    // paste modal, no tile grid.
    await expect(howto.locator('h2')).toHaveText('Nothing to swipe yet');
    await expect(howto.locator('.howto-steps li')).toHaveCount(3);
    // D93: the copy button left step 1 — it sits below the steps on its
    // own centred line (the "Ask ChatGPT" ghost twin shared that line
    // until D109), not an item inside them.
    await expect(howto.locator('.howto-steps + .howto-cta-row .howto-copy-instructions')).toHaveCount(1);
    await expect(howto.locator('.howto-steps .howto-copy-instructions')).toHaveCount(0);
    await expect(page.locator('.howto-copy-instructions')).toHaveText('Copy instructions');
    await expect(page.locator('.howto-json-input')).toBeVisible();
    // The Add button is NOT shown while the field is empty (user ask): the
    // paste triggers the import on its own. Typing makes the explicit
    // button appear (escape hatch for typed input / retry).
    await expect(page.locator('.howto-insert')).toHaveCount(0);
    await page.locator('.howto-json-input').fill('x');
    await expect(page.locator('.howto-insert')).toBeVisible();
    await expect(page.locator('.howto-insert')).toHaveText('Add');
    // The empty-pool load error must not steal the screen (the how-to IS
    // the empty state).
    await expect(page.locator('.overlay.show')).toHaveCount(0);
  });

  test('the copy-instructions button copies the agent guide', async ({ page, context }) => {
    await grantClipboard(context);
    // WebKit has no clipboard-read permission — capture the app's writes.
    if (test.info().project.name === 'webkit') await installClipboardHook(page);
    await page.goto('/');
    await waitForStartScreen(page);

    await page.locator('.howto-copy-instructions').click();
    await expect(page.locator('.toast.show')).toContainText('Instructions copied');

    // The copied text is the agent guide (the /agent.md content) — the
    // discovery channel (D69) made one click.
    const copied = await readClipboard(page);
    expect(copied).toContain('swipe-anything');
    expect(copied).toContain('contract');
  });

  test("the start card's JSON field fills the app live and dismisses the screen", async ({
    page,
  }) => {
    await page.goto('/');
    await waitForStartScreen(page);
    await expect(page.locator('.howto-card')).toBeVisible();

    // A contract-4 payload imports inline and lands live (design §4.3): the
    // start screen dismisses and the imported pool is on screen — no
    // reload, no modal.
    await page.locator('.howto-json-input').fill(
      JSON.stringify({
        contract: 4,
        key: 'scifi-night',
        items: [{ name: 'Dune' }, { name: 'Arrival' }, { name: 'Solaris' }],
      }),
    );
    await expect(page.locator('.howto-insert')).toBeEnabled();
    await page.locator('.howto-insert').click();

    await expect(page.locator('.mode-select')).toHaveClass(/dismissed/);
    await expect(page.locator('.card.top .card-name')).toHaveText('Dune');
    await expect(page.locator('.progress-label')).toHaveText('0 / 3 items');
    await expect(page.locator('.overlay.show')).toHaveCount(0);
  });

  test('pasting valid JSON auto-imports — no Add click needed', async ({ page }) => {
    await page.goto('/');
    await waitForStartScreen(page);
    await expect(page.locator('.howto-card')).toBeVisible();

    // A paste event carrying the payload (synthetic ClipboardEvent with
    // pinned clipboardData — both engines deliver it) — the import must
    // run on its own, without touching the insert button.
    await page.locator('.howto-json-input').evaluate((el, payload) => {
      const dt = new DataTransfer();
      dt.setData('text/plain', payload);
      const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'clipboardData', { value: dt });
      el.dispatchEvent(event);
    }, JSON.stringify({
      contract: 4,
      key: 'scifi-night',
      items: [{ name: 'Dune' }, { name: 'Arrival' }, { name: 'Solaris' }],
    }));

    // Dismissed WITHOUT any click: the pool landed live.
    await expect(page.locator('.mode-select')).toHaveClass(/dismissed/);
    await expect(page.locator('.card.top .card-name')).toHaveText('Dune');
    await expect(page.locator('.progress-label')).toHaveText('0 / 3 items');
  });

  test('pasting an invalid payload reports inline without a click', async ({ page }) => {
    await page.goto('/');
    await waitForStartScreen(page);

    await page.locator('.howto-json-input').evaluate((el) => {
      const dt = new DataTransfer();
      dt.setData('text/plain', 'this is not a payload');
      const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'clipboardData', { value: dt });
      el.dispatchEvent(event);
    });

    // The paste alone triggered the validation: error inline, card stays,
    // the pasted text is kept for fixing — and the Add button remains the
    // explicit path.
    await expect(page.locator('.howto-result')).toHaveClass(/error/);
    await expect(page.locator('.howto-result')).toHaveText(
      'Could not find readable JSON in this paste.'
    );
    await expect(page.locator('.howto-json-input')).toHaveValue('this is not a payload');
    await expect(page.locator('.mode-select')).not.toHaveClass(/dismissed/);
  });

  test('an invalid payload keeps the start card and reports inline', async ({ page }) => {
    await page.goto('/');
    await waitForStartScreen(page);
    await expect(page.locator('.howto-card')).toBeVisible();

    const input = page.locator('.howto-json-input');
    const result = page.locator('.howto-result');

    // No JSON at all.
    await input.fill('this is not a payload');
    await page.locator('.howto-insert').click();

    // The card stays (the import was rejected) and the error reports inline
    // in the persistent live region; the pasted text is kept for fixing.
    await expect(result).toHaveClass(/error/);
    await expect(result).toHaveText('Could not find readable JSON in this paste.');
    await expect(input).toHaveValue('this is not a payload');

    // A stale contract-3 payload (family/feature relics) is rejected as a
    // payload error — the documented remedy is re-fetching the guide.
    await input.fill(
      JSON.stringify({ contract: 3, family: 'geschenke', key: 'legacy', items: [] }),
    );
    await page.locator('.howto-insert').click();
    await expect(result).toHaveText(
      'That JSON is not in the format the app expects — copy the instructions to your agent again and ask for a fresh payload.',
    );

    // The screen never dismisses on a rejected paste.
    await expect(page.locator('.mode-select')).not.toHaveClass(/dismissed/);
    await expect(page.locator('.howto-card')).toBeVisible();
  });

  test('a no-op payload (contract 4, empty items) keeps the card', async ({ page }) => {
    await page.goto('/');
    await waitForStartScreen(page);

    // An empty items array is a legal contract-4 payload — nothing to add,
    // so the first-visit flag stays true and the card survives; the inline
    // result reports the zero counts (REQUIREMENTS §2 item 5).
    await page.locator('.howto-json-input').fill(
      JSON.stringify({ contract: 4, key: 'noop-probe', items: [] }),
    );
    await page.locator('.howto-insert').click();

    await expect(page.locator('.howto-result')).toHaveText('Added: 0');
    await expect(page.locator('.howto-result')).not.toHaveClass(/error/);
    await expect(page.locator('.mode-select')).not.toHaveClass(/dismissed/);
    await expect(page.locator('.howto-card')).toBeVisible();
  });

  test('filling a pool and emptying it again returns to the how-to', async ({ page }) => {
    // Boot first so the database exists, give the app a pool, then wipe
    // every pool again: the how-to condition is derived from the real
    // pools, not a stale flag (design §4.3).
    await page.goto('/');
    await waitForStartScreen(page);
    await injectPool(page, { key: 'anna', items: [{ name: 'Kerze' }] });
    await page.reload();
    // Data exists → the start screen dismisses itself (N2) and the app is
    // usable without any tile click.
    await expect(page.locator('.mode-select')).toBeHidden({ timeout: 15_000 });
    await expect(page.locator('.card.top .card-name')).toHaveText('Kerze');

    // Every pool emptied again → reload → the how-to card is back.
    await clearPools(page);
    await page.reload();
    await waitForStartScreen(page);
    await expect(page.locator('.howto-card')).toBeVisible();
    await expect(page.locator('.overlay.show')).toHaveCount(0);
  });

  test('the card stays away once everything was swiped — the drained state shows', async ({
    page,
  }) => {
    // The card means "nothing to swipe yet" — once data exists ANYWHERE
    // (liked/suggested carry the swiped cards), the app shows its last
    // state instead: a drained current pool is not a first visit.
    await page.goto('/');
    await waitForStartScreen(page);
    await injectPool(page, { key: 'anna', items: [{ name: 'Kerze' }, { name: 'Seife' }] });
    await page.reload();
    await expect(page.locator('.mode-select')).toBeHidden({ timeout: 15_000 });
    await expect(page.locator('.card.top .card-name')).toHaveText('Kerze');

    // Swipe both cards away (keyboard arrows decide like / nope), waiting
    // out each fly-off — the busy gate swallows decisions mid-animation.
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.card.top .card-name')).toHaveText('Seife');
    await expect(page.locator('.card.flying')).toHaveCount(0);
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.empty')).toBeVisible();

    // The persist is fire-and-forget: poll until both likes reached the
    // database (one transaction moves all three sections) — reloading
    // earlier would resurrect the last card (swipe.spec pattern).
    await expect
      .poll(
        async () => {
          const liked = await readSection(page, 'liked');
          const items = (liked?.['anna'] as Array<{ name: string }> | undefined) ?? [];
          return items.map((item) => item.name);
        },
        { message: 'both likes must reach the database before the reload' },
      )
      .toEqual(['Kerze', 'Seife']);

    // Reload: liked/suggested carry data, so the app must NOT fall back
    // to the how-to card. The dismissal IS the settle signal — while the
    // boot check runs the screen is up; with the card due it STAYS up
    // (that wait is the failure), fixed it dismisses itself (N2).
    await page.reload();
    await expect(page.locator('.mode-select')).toBeHidden({ timeout: 15_000 });
    await expect(page.locator('.howto-card')).toHaveCount(0);
    await expect(page.locator('.empty')).toBeVisible();
    // The drained state opens the refill dialog by itself (D105) — the
    // start card stays away, the fill path leads.
    await expect(page.locator('.paste-modal')).toHaveClass(/open/);
  });

  test.describe('Locale independence (D89)', () => {
    test.use({ locale: 'de-DE' });

    test('a German browser still gets the English card', async ({ page }) => {
      // The family string tables are gone with the families (R7): one
      // English table feeds every surface — the browser language no longer
      // shapes the start card.
      await page.goto('/');
      await waitForStartScreen(page);
      await expect(page.locator('.howto-card h2')).toHaveText('Nothing to swipe yet');
      await expect(page.locator('.howto-copy-instructions')).toHaveText('Copy instructions');
      // Paste-only UX holds in every locale: no Add button while empty.
      await expect(page.locator('.howto-insert')).toHaveCount(0);
    });
  });
});