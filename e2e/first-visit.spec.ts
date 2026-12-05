/**
 * E2E tests — the first-visit how-to card (REQUIREMENTS.md §2): when no
 * category pool carries a single item, the start screen shows a minimalist
 * how-to card instead of the category tiles; the app is inert until an agent
 * fills it (reload brings the normal start screen back).
 */

import { test, expect } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { resetData } from './helpers';

/** Wipes every pool so the app sees a true first visit. */
function wipeAllPools(): void {
  const dir = (...parts: string[]): string => join(process.cwd(), 'data', ...parts);
  writeFileSync(dir('mtg', 'suggestions.json'), JSON.stringify({ version: 1, current: {}, deck: {}, meta: {} }));
  writeFileSync(dir('mtg', 'commander-suggestions.json'), JSON.stringify({ version: 1, current: {} }));
  writeFileSync(dir('geschenke', 'suggestions.json'), JSON.stringify({ version: 1, current: {}, given: {}, meta: {} }));
}

test.describe('First-visit how-to', () => {
  test.beforeEach(async ({ request }) => {
    await resetData(request);
  });

  test('how-to replaces the tiles only while every pool is empty', async ({ page, request }) => {
    // Seeded state: the normal category select.
    await page.goto('/');
    await expect(page.locator('.mode-option').first()).toBeVisible();
    await expect(page.locator('.howto-card')).toHaveCount(0);

    // Wipe every pool → reload → the how-to card replaces the tiles.
    wipeAllPools();
    await page.reload();
    const howto = page.locator('.howto-card');
    await expect(howto).toBeVisible();
    await expect(page.locator('.mode-option')).toHaveCount(0);
    // The card points at the agent contract, and the empty-pool load error
    // must not steal the screen (the how-to IS the empty state).
    await expect(howto).toContainText('/__agent');
    await expect(page.locator('.overlay.show')).toHaveCount(0);

    // An agent fills a pool → reload → the app is usable again: tiles back,
    // no error overlay covering the start screen (the wiped MTG default
    // category must not block reaching the healthy family).
    await request.post('/geschenke/suggestions', { data: { key: 'anna', cards: ['Kerze'] } });
    await page.reload();
    await expect(page.locator('.howto-card')).toHaveCount(0);
    await expect(page.locator('.mode-option').first()).toBeVisible();
    await expect(page.locator('.overlay.show')).toHaveCount(0);

    await resetData(request);
  });

  test('a broken default category must not block the start screen', async ({ page, request }) => {
    // Corrupt the MTG file while geschenke stays healthy: the boot load of
    // the default category fails, but the start screen must survive and the
    // healthy family must be reachable.
    writeFileSync(join(process.cwd(), 'data', 'mtg', 'suggestions.json'), '{ not json');
    await page.goto('/');
    await expect(page.locator('.mode-option').first()).toBeVisible();
    await expect(page.locator('.overlay.show')).toHaveCount(0);

    // Pick Geschenke → the app loads and swipes.
    await page.locator('.mode-option[data-category="geschenke"]').click();
    await expect(page.locator('.mode-select')).toHaveClass(/dismissed/);
    await expect(page.locator('.card.top .card-name')).toBeVisible();
    await expect(page.locator('.overlay.show')).toHaveCount(0);

    await resetData(request);
  });
});
