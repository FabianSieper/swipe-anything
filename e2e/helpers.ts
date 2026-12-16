/**
 * Shared e2e helpers.
 *
 * The app shows a full-screen start screen on boot (REQUIREMENTS.md §2)
 * and keeps ALL user data in the browser (IndexedDB — src/app/data/db.ts):
 * every swipe persists locally. Since R5 the server is purely static — it
 * serves dist/ and nothing else. The app also starts EMPTY (D73 — no
 * auto-seed): a fresh context lands on the how-to card, so tests that need
 * pools must (a) inject them into the browser database and (b) let the
 * start screen dismiss itself (R7: data exists → auto-dismiss, no tile
 * click). clearPools / injectPool / readSection operate on IndexedDB
 * directly; injectFixturePools restores the seed-equivalent content
 * openApp relies on.
 *
 * R7 (D86): one generic group space — every section record lives under
 * `app|groups|<section>` and maps group keys to their values (current /
 * suggested / liked pools + the groupContext note). The family/feature
 * layering is gone.
 */

import { Page, BrowserContext, expect, Locator } from '@playwright/test';

/** The app database name (mirror of DB_NAME in src/app/data/db.ts). */
const DB_NAME = 'swipe-anything';

/** The section namespace (mirror of sectionId in src/app/data/db.ts). */
const SECTION_PREFIX = 'app|groups|';

/**
 * Clears the app's pools in the browser database (IndexedDB) — every
 * section record goes (R7: one generic space, no family scoping).
 *
 * The app state record is deliberately KEPT — it is inert since the
 * seed removal (D73); clearing pools only empties the pools.
 *
 * Prerequisite: the app has booted at least once (openApp, or goto and
 * wait for the start screen) — the database must exist. When it does not
 * (or carries no sections store), the store-less shell the versionless
 * open created is deleted again and this returns without error: an empty
 * pool set is semantically identical to "nothing to clear" (F2-B).
 */
export async function clearPools(page: Page): Promise<void> {
  await page.evaluate(async (args) => {
    const [dbName] = args;
    const db = await new Promise<IDBDatabase | null>((resolve) => {
      const req = indexedDB.open(dbName); // no version → no upgrade
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
    if (!db) return;
    if (!db.objectStoreNames.contains('sections')) {
      // The app never booted: delete the shell so the app's versioned open
      // still runs its upgrade.
      db.close();
      await new Promise<void>((resolve) => {
        const del = indexedDB.deleteDatabase(dbName);
        del.onsuccess = () => resolve();
        del.onerror = () => resolve();
        del.onblocked = () => resolve();
      });
      return;
    }
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('sections', 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
      const store = tx.objectStore('sections');
      const cursor = store.openCursor();
      cursor.onsuccess = () => {
        const c = cursor.result;
        if (!c) return;
        store.delete(c.key);
        c.continue();
      };
    });
    db.close();
  }, [DB_NAME] as const);
}

/** One pool injection: the group key, its current list and optional note. */
export interface PoolInjection {
  /** Group key (the picker's label). */
  key: string;
  /** The current-list content written for the key (generic items). */
  items: unknown[];
  /**
   * The group note (groupContext section) for the key. Optional — a
   * missing note leaves the picker's meta line empty.
   */
  groupContext?: string;
}

/**
 * Injects a pool into the browser database — read-modify-write (existing
 * keys of the section are preserved). The app picks the data up on the
 * next load: call openApp again (or reload) afterwards.
 *
 * The key becomes a picker candidate as soon as `current` carries items
 * for it (R7: candidates derive from the pool sections — no separate
 * registration section is needed).
 *
 * Prerequisite: the app has booted at least once (the database exists).
 * Throws otherwise — injecting into the store-less shell would poison the
 * app's versioned open (F2-B).
 */
export async function injectPool(page: Page, injection: PoolInjection): Promise<void> {
  await page.evaluate(async (args) => {
    const [dbName, inj, prefix] = args;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(dbName);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    try {
      if (!db.objectStoreNames.contains('sections')) {
        throw new Error(
          'injectPool: the app has not booted yet — openApp() (or goto + wait for the start screen) first'
        );
      }
      // [section, value] pairs: the current list always, the note when set.
      const writes: Array<[string, unknown]> = [['current', inj.items]];
      if (inj.groupContext !== undefined) {
        writes.push(['groupContext', inj.groupContext]);
      }
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('sections', 'readwrite');
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
        const store = tx.objectStore('sections');
        const step = (i: number): void => {
          if (i >= writes.length) return;
          const [section, value] = writes[i];
          const id = `${prefix}${section}`;
          const getReq = store.get(id);
          getReq.onsuccess = () => {
            const record = getReq.result ?? { id, data: {} };
            record.data[inj.key] = value;
            store.put(record);
            step(i + 1);
          };
        };
        step(0);
      });
    } finally {
      db.close();
    }
  }, [DB_NAME, injection, SECTION_PREFIX] as const);
}

/**
 * Reads one section record from the browser database (key → value map).
 * `section` is the plain name ('current', 'suggested', 'liked',
 * 'groupContext'). Returns undefined when the section was never written —
 * or when the app has not booted yet (the store-less shell is deleted
 * again, F2-B). Read-only sibling of injectPool.
 */
export async function readSection(
  page: Page,
  section: string,
): Promise<Record<string, unknown> | undefined> {
  return page.evaluate(async (args) => {
    const [dbName, prefix, section] = args;
    const db = await new Promise<IDBDatabase | null>((resolve) => {
      const req = indexedDB.open(dbName); // no version → no upgrade
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
    if (!db) return undefined;
    if (!db.objectStoreNames.contains('sections')) {
      db.close();
      await new Promise<void>((resolve) => {
        const del = indexedDB.deleteDatabase(dbName);
        del.onsuccess = () => resolve();
        del.onerror = () => resolve();
        del.onblocked = () => resolve();
      });
      return undefined;
    }
    try {
      const record = await new Promise<{ data?: Record<string, unknown> } | undefined>((resolve, reject) => {
        const tx = db.transaction('sections', 'readonly');
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
        const req = tx.objectStore('sections').get(`${prefix}${section}`);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      return record?.data;
    } finally {
      db.close();
    }
  }, [DB_NAME, SECTION_PREFIX, section] as const);
}

/**
 * Grants clipboard permissions for the copy tests. Chromium grants both.
 * WebKit (1.65.x) does NOT accept `clipboard-write` once the context has a
 * page — its per-page permission path (Emulation.grantPermissions) only
 * knows `clipboard-read` — so the combined grant throws there and we fall
 * back to the read grant. WebKit's read-BACK stays impossible regardless
 * (readText refuses even with activation): the copy tests capture the
 * app's writeText there (installClipboardHook).
 */
export async function grantClipboard(context: BrowserContext): Promise<void> {
  try {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  } catch {
    try {
      await context.grantPermissions(['clipboard-read']);
    } catch {
      /* nothing grantable — the hook covers the WebKit read side */
    }
  }
}

/**
 * WebKit refuses `clipboard.readText()` even with user activation (no
 * permission model to grant). For WebKit runs the copy tests install this
 * hook instead: it records every writeText before the app loads, and
 * readClipboard returns the last recorded write. Chromium keeps reading the
 * real clipboard.
 */
export async function installClipboardHook(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __clipboardWrites?: string[] };
    w.__clipboardWrites = [];
    const write = navigator.clipboard.writeText.bind(navigator.clipboard);
    navigator.clipboard.writeText = (text: string) => {
      w.__clipboardWrites!.push(text);
      return write(text);
    };
  });
}

/**
 * Waits until the start screen has SETTLED — the how-to card (R7: no
 * category tiles anymore, the screen is how-to-only). While the boot
 * check is in flight the screen shows the logo only; once settled, the
 * database exists, so injectPool/clearPools can run (their versionless
 * open needs the app's versioned upgrade to have created the stores —
 * F2-B).
 */
export async function waitForStartScreen(page: Page): Promise<void> {
  await expect(page.locator('.mode-select')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.howto-card').first()).toBeVisible({ timeout: 15_000 });
}

/**
 * Injects the seed-equivalent fixture pools (D73: the app no longer
 * auto-seeds — a fresh context starts empty on the how-to card).
 *
 * Two generic groups so the picker has something to switch between:
 * «movie-nights» (3 items) and «oma-erika» (4 items, the first
 * candidate alphabetically is «movie-nights»). Content mirrors the
 * pre-R7 fixtures' spirit — the gift group keeps Oma Erika's ideas.
 */
export async function injectFixturePools(page: Page): Promise<void> {
  await injectPool(page, {
    key: 'movie-nights',
    items: [
      { name: 'Interstellar', description: 'Sci-Fi, 169 min' },
      { name: 'Whiplash', description: 'Jazz-Drama, 106 min' },
      { name: 'Past Lives', description: 'Drama, 105 min' },
    ],
    groupContext: 'Movie night with Leo',
  });
  await injectPool(page, {
    key: 'oma-erika',
    items: [
      { name: 'Puzzle', description: '1000 Teile, Landschaft' },
      { name: 'Wolldecke', description: 'Handgemacht, warm' },
      { name: 'Grüner Tee', description: 'Lossen Blatttee' },
      { name: 'Fotobuch', description: 'Familiendie 2026' },
    ],
    groupContext: 'Oma Erika, Geburtstag',
  });
}

/**
 * Open the app with the fixture pools injected and wait until the session
 * has loaded (the progress label shows a non-zero total).
 *
 * The app starts EMPTY (D73): a fresh context lands on the how-to card.
 * This helper waits for the start screen to settle (the database exists),
 * injects the fixtures and reloads once — with data present the start
 * screen dismisses itself at boot (R7, N2: no tile click anymore) and
 * the app loads the first candidate group («movie-nights», sorted).
 *
 * @param key - optional group to switch to via the picker after the load
 *   (the picker is visible because the fixtures carry two groups).
 *
 * The app makes no external requests of its own (R7 Phase A, D88 —
 * Scryfall gone); specs that inject image URLs answer them per route,
 * so the suite stays hermetic.
 */
export async function openApp(page: Page, key?: string): Promise<void> {
  await page.goto('/');
  await waitForStartScreen(page);
  await injectFixturePools(page);
  await page.reload();

  // Data exists → the start screen dismisses itself (N2).
  await expect(page.locator('.mode-select')).toBeHidden({ timeout: 15_000 });

  // Wait for the data: "0 / 0 items" while loading → "0 / 3 items" once loaded.
  await expect(page.locator('.progress-label')).toHaveText(/\/ [1-9]/, { timeout: 15_000 });

  if (key) {
    const chip = page.locator('.picker-btn .picker-btn-name');
    await expect(chip).toBeVisible({ timeout: 15_000 });
    const chipText = (await chip.textContent())?.trim();
    if (chipText !== key) {
      // Not the active group — switch via the picker.
      await page.locator('.picker-btn').click();
      await page
        .locator('.picker-menu-item')
        .filter({ hasText: key })
        .first()
        .click();
      await expect(chip).toHaveText(key, { timeout: 15_000 });
    }
  }
}

/**
 * Reads the clipboard. Chromium/Firefox: callers must have granted
 * `clipboard-read` (see grantClipboard) and the page must be focused.
 * WebKit (installClipboardHook): returns the last writeText the app made —
 * readText is not allowed there.
 */
export async function readClipboard(page: Page): Promise<string> {
  await page.bringToFront();
  const captured = await page.evaluate(() => {
    const w = window as unknown as { __clipboardWrites?: string[] };
    const writes = w.__clipboardWrites;
    return Array.isArray(writes) && writes.length ? writes[writes.length - 1] : null;
  });
  if (captured !== null) return captured;
  return page.evaluate(() => navigator.clipboard.readText());
}

/**
 * Drags the top card horizontally by `dx` pixels (positive = right/like) and
 * releases — the drag-swipe gesture.
 */
export async function dragCard(page: Page, dx: number): Promise<void> {
  const card = page.locator('.card.top');
  const box = await card.boundingBox();
  if (!box) throw new Error('top card has no bounding box');
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  // Step in small increments so the drag registers as a real gesture.
  const steps = 8;
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(cx + (dx * i) / steps, cy, { steps: 2 });
  }
  await page.mouse.up();
}
/**
 * Clicks an Ask-ChatGPT jump anchor (D98/D101/D104) and lets the popup it
 * opens run free: chatgpt.com is intercepted so CI never touches the
 * network. The popup is deliberately NOT awaited and NOT closed — the D104
 * dialog jump fires ~2 s after the click, and Playwright-WebKit crashes the
 * opener page when a popup opened via window.open without `noopener` is
 * closed while the caller still asserts on it (crash is close-triggered,
 * not open-triggered). Callers assert on the toast/clipboard, not on the
 * popup itself; the popup rides out with the context teardown.
 */
export async function clickJump(
  page: Page,
  context: BrowserContext,
  anchor: Locator,
): Promise<void> {
  await context.route(/chatgpt\.com/, (route) => route.abort());
  void context.waitForEvent('page').catch(() => {});
  await anchor.click();
}
