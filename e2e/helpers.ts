/**
 * Shared e2e helpers.
 *
 * The app shows a full-screen category-select on boot (REQUIREMENTS.md §2)
 * and keeps ALL user data in the browser (IndexedDB — src/app/data/db.ts):
 * every swipe persists locally, and the server's data files are stale for
 * the app since the browser-only switch (R1b). The app also starts EMPTY
 * (D73 — no auto-seed): a fresh context lands on the how-to card, so tests
 * that need pools must (a) inject them into the browser database and
 * (b) dismiss the start screen. clearPools / injectPool / readSection
 * operate on IndexedDB directly; injectFixturePools restores the old
 * seed-equivalent content openApp relies on. resetData is kept ONLY for
 * the pure-API specs (the server stays up until R5).
 */

import { Page, APIRequestContext, BrowserContext, expect } from '@playwright/test';

/** Swipe-category ids (mirror of src/app/data/categories.ts). */
export type Category = 'mtg-cards' | 'mtg-commanders' | 'geschenke';

/** The app database name (mirror of DB_NAME in src/app/data/db.ts). */
const DB_NAME = 'swipe-anything';

/**
 * Restores the server's data files to the seed snapshots.
 *
 * API-SPECS ONLY (R1b): the app reads/writes IndexedDB exclusively now —
 * this reset has no effect on app behaviour. The server (and its files)
 * stays live until R5 for the old agent contract; the pure-API specs rely
 * on a clean server state.
 */
export async function resetData(request: APIRequestContext): Promise<void> {
  const res = await request.post('/__test/reset');
  expect(res.ok()).toBeTruthy();
}

/**
 * Clears the app's pools in the browser database (IndexedDB).
 *
 * - `family` (e.g. 'mtg'): only records whose section id starts with
 *   `family|` are deleted; without it, every section record goes.
 * - The app state record is deliberately KEPT — it is inert since the
 *   seed removal (D73); clearing pools only empties the pools.
 *
 * Prerequisite: the app has booted at least once (openApp, or goto and
 * wait for the start screen) — the database must exist. When it does not
 * (or carries no sections store), the store-less shell the versionless
 * open created is deleted again and this returns without error: an empty
 * pool set is semantically identical to "nothing to clear" (F2-B).
 */
export async function clearPools(page: Page, family?: string): Promise<void> {
  await page.evaluate(async (args) => {
    const [dbName, prefix] = args;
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
        if (!prefix || String(c.key).startsWith(prefix)) store.delete(c.key);
        c.continue();
      };
    });
    db.close();
  }, [DB_NAME, family ? `${family}|` : null] as const);
}

/** One pool injection: the current list plus extra section entries for the key. */
export interface PoolInjection {
  /** Data family ('mtg' | 'geschenke'). */
  family: string;
  /** Feature key for the current list ('' | 'cards' | 'commanders'). */
  feature: string;
  /** Pool key (Archidekt link / person slug). */
  key: string;
  /** The current-list content written for the key. */
  items: unknown[];
  /**
   * Extra sections to write for the key — section name → the value stored
   * for this key. They land in the family's SHARED (feature-less) layer:
   * the registration sections are what makes a key a picker candidate
   * (F4-B) — MTG `deck`, Geschenke `meta` (an empty meta mirrors the old
   * auto-registration: the label falls back to the key).
   */
  extraSections?: Record<string, unknown>;
}

/**
 * Injects a pool into the browser database — read-modify-write (existing
 * keys of the section are preserved). The app picks the data up on the
 * next load: call openApp again (or reload) afterwards.
 *
 * Layering: `items` go to the feature's `current` section; every
 * `extraSections` entry goes to the shared layer (feature '') — the deck
 * list / meta registration sections the picker candidates come from.
 *
 * Prerequisite: the app has booted at least once (the database exists).
 * Throws otherwise — injecting into the store-less shell would poison the
 * app's versioned open (F2-B).
 */
export async function injectPool(page: Page, injection: PoolInjection): Promise<void> {
  await page.evaluate(async (args) => {
    const [dbName, inj] = args;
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
      const extra = inj.extraSections ?? {};
      // [feature, section, value] triples: current is feature-specific, the
      // registration sections (deck/meta) are shared (feature '').
      const writes: Array<[string, string, unknown]> = [[inj.feature, 'current', inj.items]];
      for (const section of Object.keys(extra)) {
        writes.push(['', section, extra[section]]);
      }
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('sections', 'readwrite');
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
        const store = tx.objectStore('sections');
        const step = (i: number): void => {
          if (i >= writes.length) return;
          const [feature, section, value] = writes[i];
          const id = `${inj.family}|${feature}|${section}`;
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
  }, [DB_NAME, injection] as const);
}

/**
 * Reads one section record from the browser database (key → value map).
 * Returns undefined when the section was never written — or when the app
 * has not booted yet (the store-less shell is deleted again, F2-B).
 * Read-only sibling of injectPool.
 */
export async function readSection(
  page: Page,
  family: string,
  feature: string,
  section: string,
): Promise<Record<string, unknown> | undefined> {
  return page.evaluate(async (args) => {
    const [dbName, family, feature, section] = args;
    const db = await new Promise<IDBDatabase | null>((resolve) => {
      const req = indexedDB.open(dbName);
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
        const req = tx.objectStore('sections').get(`${family}|${feature}|${section}`);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      return record?.data;
    } finally {
      db.close();
    }
  }, [DB_NAME, family, feature, section] as const);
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
 * Waits until the start screen has SETTLED — how-to card or category
 * tiles. While the boot check is in flight the screen shows the logo
 * only; once settled, the database exists, so injectPool/clearPools can
 * run (their versionless open needs the app's versioned upgrade to have
 * created the stores — F2-B).
 */
export async function waitForStartScreen(page: Page): Promise<void> {
  await expect(page.locator('.mode-select')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.howto-card, .mode-option').first()).toBeVisible({ timeout: 15_000 });
}

/**
 * Injects the seed-equivalent fixture pools (D73: the app no longer
 * auto-seeds — a fresh context starts empty on the how-to card).
 *
 * The content mirrors the old shipped seed 1:1, so every content-
 * dependent premise of the pre-seed era holds: Sol Ring first among the
 * 8 MTG cards ("1 / 8 cards"), Puzzle first among Oma Erika's 4 gifts
 * ("1 / 4 Ideen"), the picker's "Test Deck" label, the given "Buch".
 */
export async function injectFixturePools(page: Page): Promise<void> {
  const deck = 'https://archidekt.com/decks/test-deck';
  await injectPool(page, {
    family: 'mtg',
    feature: 'cards',
    key: deck,
    items: [
      'Sol Ring',
      'Counterspell',
      'Lightning Bolt',
      'Birds of Paradise',
      'Thought Erasure',
      'Path to Exile',
      'Rhystic Study',
      'Swords to Plowshares',
    ],
    extraSections: {
      deck: ['Mountain', 'Forest', 'Island', 'Plains', 'Swamp'],
      meta: { name: 'Test Deck', commander: "Atraxa, Praetors' Voice", colors: ['G', 'W', 'U', 'B'] },
    },
  });
  await injectPool(page, {
    family: 'mtg',
    feature: 'commanders',
    key: deck,
    items: [
      "Atraxa, Praetors' Voice",
      'Kenrith, the Returned King',
      'Yurlok of Scorch Thrash',
      'The Ur-Dragon',
      'Prossh, Skyraider of Kher',
    ],
  });
  await injectPool(page, {
    family: 'geschenke',
    feature: '',
    key: 'oma-erika',
    items: [
      { name: 'Puzzle', description: '1000 Teile, Landschaft' },
      { name: 'Wolldecke', description: 'Handgemacht, warm' },
      { name: 'Grüner Tee', description: 'Lossen Blatttee' },
      { name: 'Fotobuch', description: 'Familiendie 2026' },
    ],
    extraSections: {
      meta: { name: 'Oma Erika', occasion: 'Geburtstag', budget: 50 },
      given: [{ name: 'Buch' }],
    },
  });
}

/** 1×1 transparent PNG as a data URL — the mock card art (no network). */
export const MOCK_CARD_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/**
 * The card name a Scryfall request targets — the search `q` param (with
 * the `lang:en ` prefix the lookup adds) or the exact `exact` param.
 * Shared by the global mock and specs that mock Scryfall themselves, so
 * the query-format knowledge lives in one place (next to mockCardData).
 */
export function scryfallRequestName(url: URL): string {
  return (
    (url.searchParams.get('q') ?? '').replace(/^lang:en\s+/, '') ||
    url.searchParams.get('exact') ||
    ''
  );
}

/**
 * Hermetic Scryfall mock (R5): the app queries Scryfall directly from
 * the browser, so every app spec owns that boundary — no spec may hit
 * the live API (a prefetch storm rate-limited the suite: 429 → backoff
 * → no art → the preview test failed on a zero-height box). The answer
 * follows each endpoint's shape; the search hit carries the requested
 * name, so the lookup's fuzzy→exact rule (card-lookup.ts) accepts it.
 *
 * Register BEFORE the first navigation (openApp does). A test that
 * registers its OWN `**api.scryfall.com/**` route LATER takes precedence
 * — Playwright checks routes in reverse registration order — so such a
 * test passes `{ mockCards: false }` to openApp.
 */
export async function mockCardData(page: Page): Promise<void> {
  await page.route('**api.scryfall.com/**', async (route) => {
    const url = new URL(route.request().url());
    const name = scryfallRequestName(url) || 'Unknown Card';
    const card = {
      name,
      mana_cost: '{2}',
      type_line: 'Creature — Test',
      oracle_text: 'E2E mock card.',
      edhrec_rank: 1,
      image_uris: { normal: MOCK_CARD_PNG },
      prices: { eur: '1.00', usd: '1.00' },
    };
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify(url.pathname.includes('/search') ? { data: [card] } : card),
    });
  });
}

/**
 * Open the app with the fixture pools injected, pick a swipe category on
 * the start screen and wait until the session has loaded (the progress
 * label shows a non-zero total).
 *
 * The app starts EMPTY (D73): a fresh context lands on the how-to card.
 * This helper waits for the start screen to settle (the database exists),
 * injects the fixtures and reloads once — the app then reads them and
 * shows the tiles. Budgets match the old cold-boot seed import: the two
 * fast boots replace one slow seeded boot.
 *
 * Card lookups are mocked (mockCardData) unless `mockCards: false` —
 * for a test that registers its own Scryfall route first.
 */
export async function openApp(
  page: Page,
  category: Category = 'mtg-cards',
  opts: { mockCards?: boolean } = {},
): Promise<void> {
  if (opts.mockCards !== false) await mockCardData(page);
  await page.goto('/');
  await waitForStartScreen(page);
  await injectFixturePools(page);
  await page.reload();

  const select = page.locator('.mode-select');
  await expect(select).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.mode-option').first()).toBeVisible({ timeout: 15_000 });
  await page.locator(`.mode-option[data-category="${category}"]`).click();
  await expect(select).toBeHidden();

  // Wait for the data: "0 / 0 …" while loading → "0 / 8 cards" once loaded.
  await expect(page.locator('.progress-label')).toHaveText(/\/ [1-9]/, { timeout: 15_000 });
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