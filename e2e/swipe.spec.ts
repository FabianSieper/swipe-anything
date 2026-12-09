/**
 * E2E tests — swipe flows (like, nope, drag, undo) and the start-screen
 * keyboard gate.
 *
 * The fixture group «movie-nights» carries three items (Interstellar,
 * Whiplash, Past Lives); the progress label ("X / 3 items") and the panel
 * badge counts are the observable proof that a swipe advanced the session.
 * Every swipe persists to the browser database (IndexedDB) — the
 * readSection checks below read the database directly.
 *
 * Timing: a decision runs a 340 ms fly-off during which the stage is busy
 * (further swipes are ignored) — the specs wait out each fly-off (the undo
 * button re-enables when it is done) before deciding again.
 */

import { test, expect } from '@playwright/test';
import { StagePage } from './pages/stage.page';
import { openApp, dragCard, readSection, waitForStartScreen } from './helpers';

test.describe('Swipe flows', () => {
  test('the like button likes the top card', async ({ page }) => {
    await openApp(page);

    const stage = new StagePage(page);
    await stage.like();

    // Progress advances and the liked badge counts up…
    await expect(stage.progressLabel).toHaveText('1 / 3 items');
    await expect(stage.likedBadge).toHaveText('1');
    await expect(stage.suggestedBadge).toHaveText('1');
    // …and the swiped card leaves the pool: the next fixture item takes
    // its place on top of the stack.
    await expect(stage.topCard.locator('.card-name')).toHaveText('Whiplash');
  });

  test('the reject button rejects the top card', async ({ page }) => {
    await openApp(page);

    const stage = new StagePage(page);
    await stage.nope();

    await expect(stage.progressLabel).toHaveText('1 / 3 items');
    await expect(stage.suggestedBadge).toHaveText('1');
    // A reject never lands in liked.
    await expect(stage.likedBadge).toBeHidden();
    await expect(stage.topCard.locator('.card-name')).toHaveText('Whiplash');
  });

  test('keyboard arrows decide like / nope', async ({ page }) => {
    await openApp(page);

    const stage = new StagePage(page);
    await page.keyboard.press('ArrowRight');
    await expect(stage.progressLabel).toHaveText('1 / 3 items');
    // Wait out the fly-off — swipes during it are ignored.
    await expect(stage.undoButton).toBeEnabled();
    await page.keyboard.press('ArrowLeft');
    await expect(stage.progressLabel).toHaveText('2 / 3 items');
    // Bookkeeping: both decisions sit in suggested, only the like in liked.
    await expect(stage.suggestedBadge).toHaveText('2');
    await expect(stage.likedBadge).toHaveText('1');
    await expect(stage.topCard.locator('.card-name')).toHaveText('Past Lives');
  });

  test('dragging the card right likes it', async ({ page }) => {
    await openApp(page);

    const stage = new StagePage(page);
    await dragCard(page, 220); // past the 90px commit threshold

    await expect(stage.progressLabel).toHaveText('1 / 3 items');
    await expect(stage.likedBadge).toHaveText('1');
  });

  test('dragging the card left rejects it', async ({ page }) => {
    await openApp(page);

    const stage = new StagePage(page);
    await dragCard(page, -220);

    await expect(stage.progressLabel).toHaveText('1 / 3 items');
    await expect(stage.suggestedBadge).toHaveText('1');
    await expect(stage.likedBadge).toBeHidden();
  });

  test('a short drag snaps back without a decision', async ({ page }) => {
    await openApp(page);

    const stage = new StagePage(page);
    const box = await stage.topCard.boundingBox();
    expect(box).not.toBeNull();
    const cx = box!.x + box!.width / 2;
    const cy = box!.y + box!.height / 2;

    // A short AND slow gesture: below the 90px commit distance and below
    // the flick velocity — the card must ease back home, never decide.
    // (The deliberate pauses keep the release velocity far under the
    // flick threshold, so the outcome cannot race the machine speed.)
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.waitForTimeout(120);
    await page.mouse.move(cx + 40, cy, { steps: 4 });
    await page.waitForTimeout(120);
    await page.mouse.up();

    await expect(stage.progressLabel).toHaveText('0 / 3 items');
    await expect(stage.likedBadge).toBeHidden();
    await expect(stage.topCard).toBeVisible();
  });

  test('the fly-off snapshots the swiped card and leaves', async ({ page }) => {
    await openApp(page);

    // Arm the in-page watcher BEFORE the decision: the flying snapshot
    // lives only for the fly-off duration (340 ms) — racing it with
    // sequential locator assertions would miss its lifetime under load.
    // The watcher reads dir + name in ONE atomic read on the first frame
    // the snapshot exists.
    const snapshot = page.evaluate(
      () =>
        new Promise<null | { dir: string | null; name: string | null }>((resolve) => {
          const deadline = performance.now() + 5_000;
          const check = (): void => {
            const flying = document.querySelector('.card.flying');
            if (flying) {
              resolve({
                dir: flying.getAttribute('data-dir'),
                name: flying.querySelector('.card-name')?.textContent ?? null,
              });
              return;
            }
            if (performance.now() > deadline) {
              resolve(null); // the decision never produced a fly-off
              return;
            }
            requestAnimationFrame(check);
          };
          check();
        }),
    );

    const stage = new StagePage(page);
    await stage.like();

    // The outgoing card is a frozen snapshot: it shows the SWIPED item
    // (not the incoming one) and flies off in the decided direction.
    expect(await snapshot).toEqual({ dir: 'like', name: 'Interstellar' });
    // …and the stage clears it once the fly-off duration is over.
    await expect(page.locator('.card.flying')).toHaveCount(0, { timeout: 3_000 });
  });

  test('undo restores the item and toasts its name', async ({ page }) => {
    await openApp(page);

    const stage = new StagePage(page);
    await stage.like();
    await expect(stage.progressLabel).toHaveText('1 / 3 items');
    await expect(stage.undoButton).toBeEnabled(); // fly-off done

    await stage.undo();

    // The item returns to its original pool position, the bookkeeping
    // unwinds and the toast names it.
    await expect(stage.progressLabel).toHaveText('0 / 3 items');
    await expect(page.locator('.toast.show')).toContainText('Undo: Interstellar');
    await expect(stage.topCard.locator('.card-name')).toHaveText('Interstellar');
    await expect(stage.likedBadge).toBeHidden();
    await expect(stage.suggestedBadge).toBeHidden();
  });

  test('undo on a fresh session toasts "Nothing to undo"', async ({ page }) => {
    await openApp(page);

    // No swipe yet — the undo stack is empty; the click reports it.
    await page.locator('.act.undo').click();
    await expect(page.locator('.toast.show')).toHaveText('Nothing to undo');
    await expect(page.locator('.progress-label')).toHaveText('0 / 3 items');
  });

  test('Space activates a focused button instead of zooming', async ({ page }) => {
    await openApp(page);

    const stage = new StagePage(page);
    await stage.like();
    await expect(stage.progressLabel).toHaveText('1 / 3 items');
    await expect(stage.undoButton).toBeEnabled(); // fly-off done

    await stage.undoButton.focus();
    await page.keyboard.press('Space');

    // The focused undo button kept its native Space activation…
    await expect(stage.progressLabel).toHaveText('0 / 3 items');
    // …and the zoom stayed shut — the shortcut must not hijack the button.
    await expect(page.locator('.zoom')).toBeHidden();
  });

  test('a canceled drag (pointercancel) snaps back without a decision', async ({ page }) => {
    await openApp(page);

    const stage = new StagePage(page);
    const box = await stage.topCard.boundingBox();
    expect(box).not.toBeNull();
    const cx = box!.x + box!.width / 2;
    const cy = box!.y + box!.height / 2;

    // Drag past the commit threshold, then the system cancels the gesture —
    // a canceled swipe must snap back, never become a persisted decision.
    await page.evaluate(
      ({ x, y }) => {
        const card = document.querySelector('.card.top')!;
        card.dispatchEvent(
          new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, isPrimary: true, pointerId: 1 }),
        );
        window.dispatchEvent(
          new PointerEvent('pointermove', { bubbles: true, clientX: x + 200, clientY: y, isPrimary: true, pointerId: 1 }),
        );
        window.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, isPrimary: true, pointerId: 1 }));
      },
      { x: cx, y: cy },
    );

    await page.waitForTimeout(300); // a committed swipe would decide after 160 ms
    await expect(stage.progressLabel).toHaveText('0 / 3 items');
    await expect(stage.likedBadge).toBeHidden();
    await expect(stage.topCard).toBeVisible();
    // …and snap HOME: the inline drag offset returns to 0px (a stuck drag
    // state would corrupt the next gesture).
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            getComputedStyle(document.querySelector('.card.top') as HTMLElement)
              .getPropertyValue('--tx')
              .trim(),
          ),
        { message: 'cancelled drag must snap back to --tx: 0px' },
      )
      .toBe('0px');
  });

  test('the swipes persist to the browser database', async ({ page }) => {
    await openApp(page);

    const stage = new StagePage(page);
    // Like Interstellar, reject Whiplash — one decision each, fly-offs
    // waited out so both persists commit.
    await stage.like();
    await expect(stage.undoButton).toBeEnabled();
    await stage.nope();
    await expect(stage.undoButton).toBeEnabled();

    // The persist is fire-and-forget — poll the sections until the IDB
    // commit lands. Bookkeeping rule (D86): every swipe lands in suggested
    // (the block-list), a like additionally in liked.
    await expect
      .poll(async () => (await readSection(page, 'liked'))?.['movie-nights'], {
        message: 'the like must persist to the liked section',
      })
      .toEqual([{ name: 'Interstellar', description: 'Sci-Fi, 169 min' }]);
    await expect
      .poll(async () => (await readSection(page, 'suggested'))?.['movie-nights'], {
        message: 'both decisions must persist to the suggested section',
      })
      .toEqual([
        { name: 'Interstellar', description: 'Sci-Fi, 169 min' },
        { name: 'Whiplash', description: 'Jazz-Drama, 106 min' },
      ]);
    // The swiped items left the current pool; the untouched fixture group
    // keeps its full list (per-key scoping).
    await expect
      .poll(async () => (await readSection(page, 'current'))?.['movie-nights'], {
        message: 'the swiped items must leave the current section',
      })
      .toEqual([{ name: 'Past Lives', description: 'Drama, 105 min' }]);
    const current = await readSection(page, 'current');
    expect((current?.['oma-erika'] as unknown[] | undefined)?.length).toBe(4);
  });
});

test.describe('Start-screen gating', () => {
  test('keyboard shortcuts are inert while the start screen is up', async ({ page }) => {
    // Fresh context: no pools at all → the how-to start screen owns the
    // session (REQUIREMENTS §2 item 4: while the modal owns keys, the
    // global shortcuts are suppressed).
    await page.goto('/');
    await waitForStartScreen(page);

    // The data layer settles to "0 / 0 items" behind the screen — the
    // premise for the assertions below.
    await expect(page.locator('.progress-label')).toHaveText('0 / 0 items', { timeout: 15_000 });

    // Blur the auto-focused dialog first: Space natively activates a
    // focused element, and we want to test the app's key handler here.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Space');

    // Nothing moved: no swipe, no zoom, the screen still up.
    await expect(page.locator('.mode-select')).toBeVisible();
    await expect(page.locator('.zoom')).toBeHidden();
    await expect(page.locator('.progress-label')).toHaveText('0 / 0 items');
  });
});