/**
 * E2E tests — the "Ask ChatGPT" jump (D98/D99/D101; REQUIREMENTS.md §2
 * item 5, §3 items 9 & 17).
 *
 * The jump is clipboard-first: the click copies a composed prompt and lets
 * the anchor's native navigation open chatgpt.com in a new tab. No ?q= — the
 * guide busts the URL ceiling (§2). External navigation is intercepted so CI
 * never touches the network: chatgpt.com is aborted via context.route and the
 * popup is closed right after it opens.
 *
 * Clipboard assertions follow copy.spec: Chromium reads the real clipboard
 * (granted), WebKit captures writeText via the hook (helpers). The privacy
 * pin (P2) uses two custom keys with guide-absent names so the not.toContain
 * assertions can never false-positive on the guide's own examples.
 */

import { test, expect, Page, BrowserContext } from '@playwright/test';
import { StagePage } from './pages/stage.page';
import { PanelPage } from './pages/panel.page';
import {
  openApp,
  readClipboard,
  grantClipboard,
  installClipboardHook,
  injectPool,
  waitForStartScreen,
  clickJump,
} from './helpers';

/** Clipboard plumbing shared by the tests that READ the clipboard. */
async function clipboardReady(page: Page, context: BrowserContext): Promise<void> {
  await grantClipboard(context);
  // WebKit has no clipboard-read permission — capture the app's writes.
  if (test.info().project.name === 'webkit') await installClipboardHook(page);
}

/** Like the top fixture card so a panel list is non-empty (a jump needs items). */
async function likeOneFixture(page: Page): Promise<void> {
  const stage = new StagePage(page);
  await stage.like();
  await expect(stage.progressLabel).toHaveText('1 / 3 items');
  await expect(stage.likeButton).toBeEnabled(); // the fly-off settled
}

/** The jump-success toast copy (D104 — one string, pinned everywhere). */
const JUMP_TOAST = 'Prompt copied — paste into ChatGPT and tell it what you\'d like to swipe';

test.describe('Ask ChatGPT — link shape (pin 1)', () => {
  test('every anchor opens bare chatgpt.com in a new tab with noopener', async ({ page }) => {
    // Start-card anchor — first visit, no data.
    await page.goto('/');
    await waitForStartScreen(page);
    const start = page.locator('.howto-card [data-chatgpt="start"]');
    await expect(start).toHaveAttribute('href', 'https://chatgpt.com/');
    await expect(start).toHaveAttribute('target', '_blank');
    await expect(start).toHaveAttribute('rel', /noopener/);

    // Panel anchors — data present, panels opened one at a time.
    await openApp(page);
    const panel = new PanelPage(page);
    await panel.openLiked();
    await expect(panel.askChatGptButton).toHaveAttribute('href', 'https://chatgpt.com/');
    await expect(panel.askChatGptButton).toHaveAttribute('target', '_blank');
    await expect(panel.askChatGptButton).toHaveAttribute('rel', /noopener/);

    // Toggle liked shut (each toggle switches only its own side — both open
    // would make the scoped foot locator strict-mode ambiguous), open suggested.
    await page.locator('[data-panel="liked"]').click();
    await expect(panel.likedPanel).toBeHidden();
    await panel.openSuggested();
    await expect(panel.askChatGptButton).toHaveAttribute('href', 'https://chatgpt.com/');
    await expect(panel.askChatGptButton).toHaveAttribute('target', '_blank');
    await expect(panel.askChatGptButton).toHaveAttribute('rel', /noopener/);

    // Dialog anchors (D101): the topbar entry's append frame and the
    // picker's «new group» entry's create-group frame — same anchor shape.
    await page.locator('[data-paste]').click();
    const appendAnchor = page.locator('.paste-card [data-chatgpt="group"]');
    await expect(appendAnchor).toHaveAttribute('href', 'https://chatgpt.com/');
    await expect(appendAnchor).toHaveAttribute('target', '_blank');
    await expect(appendAnchor).toHaveAttribute('rel', /noopener/);
    await page.keyboard.press('Escape');

    await page.locator('.picker-btn').click();
    await page.locator('.picker-menu-new').click();
    const createAnchor = page.locator('.paste-card [data-chatgpt="new-group"]');
    await expect(createAnchor).toHaveAttribute('href', 'https://chatgpt.com/');
    await expect(createAnchor).toHaveAttribute('target', '_blank');
    await expect(createAnchor).toHaveAttribute('rel', /noopener/);
  });
});

test.describe('Ask ChatGPT — start card (pin 2)', () => {
  test('first visit: the prompt is the guide + the fresh-group ask, no item section', async ({
    page,
    context,
  }) => {
    await clipboardReady(page, context);
    await page.goto('/');
    await waitForStartScreen(page);

    await clickJump(page, context, page.locator('.howto-card [data-chatgpt="start"]'));

    // The success toast proves the write resolved (WebKit: the hook records
    // before the promise settles — the toast confirms).
    await expect(page.locator('.toast.show')).toHaveText(JUMP_TOAST);

    const clipboardText = await readClipboard(page);
    // The guide rides byte for byte (P1) — it is the prompt's head.
    expect(clipboardText.startsWith('# swipe-anything — agent guide')).toBe(true);
    // The new-group framing (D99) is present ...
    expect(clipboardText).toContain('I want to create a new group');
    // ... and there is NO item section (P4): no context heading, no group key.
    // Neither string occurs in the guide, so these pins are collision-free.
    expect(clipboardText).not.toContain('## Context from the app');
    expect(clipboardText).not.toContain('Group key:');
  });
});

test.describe('Ask ChatGPT — privacy (pin 3, P2)', () => {
  test('only the active group\'s items ride along', async ({ page, context }) => {
    await clipboardReady(page, context);
    await page.goto('/');
    await waitForStartScreen(page);

    // Two keys with unique, guide-absent names and distinct notes. Custom
    // strings can never collide with the guide's own examples.
    await injectPool(page, {
      key: 'alpha-group',
      items: [{ name: 'Zephyr Lamp' }, { name: 'Quartz Clock' }],
      groupContext: 'alpha secret note',
    });
    await injectPool(page, {
      key: 'beta-group',
      items: [{ name: 'Marble Vase' }],
      groupContext: 'beta secret note',
    });
    await page.reload();

    // Data exists → the start screen dismisses; the first candidate
    // alphabetically (alpha-group) loads.
    await expect(page.locator('.mode-select')).toBeHidden({ timeout: 15_000 });
    await expect(page.locator('.progress-label')).toHaveText(/\/ [1-9]/, { timeout: 15_000 });

    // Like the first card (Zephyr Lamp) → liked = [Zephyr Lamp].
    const stage = new StagePage(page);
    await stage.like();
    await expect(stage.progressLabel).toHaveText('1 / 2 items');

    const panel = new PanelPage(page);
    await panel.openLiked();
    await clickJump(page, context, panel.askChatGptButton);
    await expect(page.locator('.toast.show')).toHaveText(JUMP_TOAST);

    const clipboardText = await readClipboard(page);
    // The active key + its liked item ride along ...
    expect(clipboardText).toContain('Group key: alpha-group');
    expect(clipboardText).toContain('Zephyr Lamp');
    // ... and nothing from the other group bleeds in (P2).
    expect(clipboardText).not.toContain('beta-group');
    expect(clipboardText).not.toContain('Marble Vase');
    // The same group's un-liked item stays out — only the panel's list rides.
    expect(clipboardText).not.toContain('Quartz Clock');
    // The group note is brief-only (P3) — it never surfaces here.
    expect(clipboardText).not.toContain('alpha secret note');
    expect(clipboardText).not.toContain('beta secret note');
  });
});

test.describe('Ask ChatGPT — clipboard failure (pin 4)', () => {
  test('the tab still opens and the toast degrades honestly', async ({ page, context }) => {
    await openApp(page);
    await likeOneFixture(page);
    const panel = new PanelPage(page);
    await panel.openLiked();

    // Stub BOTH writeClipboard paths to fail: the async API rejects AND the
    // execCommand fallback returns false. The write must report failure.
    await page.evaluate(() => {
      Object.defineProperty(navigator.clipboard, 'writeText', {
        value: () => Promise.reject(new Error('clipboard denied')),
        configurable: true,
      });
      Object.defineProperty(document, 'execCommand', {
        value: () => false,
        configurable: true,
      });
    });

    // The anchor still navigates (the tab opens) despite the clipboard failure.
    await clickJump(page, context, panel.askChatGptButton);
    await expect(page.locator('.toast.show')).toHaveText('Copy failed — please copy manually');
  });
});

test.describe('Ask ChatGPT — empty list (pin 5)', () => {
  test('the foot anchor is aria-disabled while its list is empty', async ({ page, context }) => {
    await openApp(page);
    const panel = new PanelPage(page);
    // Keep CI hermetic even if the click were (wrongly) not blocked.
    await context.route(/chatgpt\.com/, (route) => route.abort());

    // The liked panel is empty on boot.
    await panel.openLiked();
    // Parity with the Copy button: both stand down while the list is empty.
    await expect(panel.copyButton).toBeDisabled();
    await expect(panel.askChatGptButton).toHaveAttribute('aria-disabled', 'true');
    await expect(panel.askChatGptButton).toHaveClass(/disabled/);

    // The click is blocked (preventDefault): no toast, no navigation. An
    // anchor has no disabled attribute, so the aria-disabled + click block are
    // the stand-ins. dispatchEvent bypasses Playwright's actionability wait
    // (aria-disabled reads as "disabled") and fires the handler directly —
    // the same pattern copy.spec uses for the disabled Copy button.
    await panel.askChatGptButton.dispatchEvent('click');
    await expect(page.locator('.toast.show')).toHaveCount(0);
  });
});

test.describe('Ask ChatGPT — keyboard (pin 6)', () => {
  test('Enter on the focused anchor jumps and writes the clipboard', async ({ page, context }) => {
    await clipboardReady(page, context);
    await openApp(page);
    await likeOneFixture(page);
    const panel = new PanelPage(page);
    await panel.openLiked();

    await context.route(/chatgpt\.com/, (route) => route.abort());
    const popup = context.waitForEvent('page');
    // The panel slides in over 0.32s and its visibility flips at t=0, so
    // openLiked()'s visibility check passes mid-slide — focus() on an anchor
    // still off-screen is dropped (WebKit refuses it). Poll until the anchor
    // actually holds focus, then Enter activates it.
    await expect
      .poll(async () => {
        await panel.askChatGptButton.focus();
        return page.evaluate(() => document.activeElement?.getAttribute('data-chatgpt'));
      })
      .toBe('liked');
    await page.keyboard.press('Enter');
    const opened = await popup;
    await opened.close().catch(() => {});

    await expect(page.locator('.toast.show')).toHaveText(JUMP_TOAST);
    const clipboardText = await readClipboard(page);
    expect(clipboardText).toContain('Interstellar');
  });
});

test.describe('Topbar regression (pin 7)', () => {
  test('the action row still carries exactly five expanding buttons', async ({ page }) => {
    await openApp(page);
    // D98 defers a sixth pill (the brief jump): brief/export stays a pure
    // copy, so the row is paste / brief / data / suggested / liked = five.
    // §3 item 17 guards that count; this pin guards it against a future
    // "fix". With an active key the brief button is present.
    await expect(page.locator('.topbar-actions .icon-btn-expand')).toHaveCount(5);
  });
});