/**
 * E2E tests — the copy-only path (D109: REQUIREMENTS.md §2 item 5, §3 items
 * 9 & 17).
 *
 * The "Ask ChatGPT" jump (D98) is gone — every placement now leads through
 * the copy buttons — so the spec shrinks to its one survivor: the
 * five-pill guard (§3 item 17), now protecting the copy-only arrangement.
 */

import { test, expect } from '@playwright/test';
import { openApp } from './helpers';

test.describe('Topbar regression (pin 7)', () => {
  test('the action row still carries exactly five expanding buttons', async ({ page }) => {
    await openApp(page);
    // D109 kept the row intact: paste / brief / data / suggested / liked =
    // five. §3 item 17 guards that count; this pin guards it against a
    // future "fix". With an active key the brief button is present.
    await expect(page.locator('.topbar-actions .icon-btn-expand')).toHaveCount(5);
  });
});
