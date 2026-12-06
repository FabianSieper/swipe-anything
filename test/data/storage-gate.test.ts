/**
 * storage-gate.ts — the pre-boot availability check (R4, D84).
 *
 * The database open is mocked (the real one runs against fake-indexeddb
 * in db.test.ts); the gate's own contract is the failure matrix: a
 * throwing localStorage probe, a rejecting open (missing indexedDB), a
 * hanging open (timeout race), a sync-throwing open and the success path
 * — plus a final integration case that runs the real open against
 * fake-indexeddb to pin the warm-connection claim.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkStorage,
  STORAGE_GATE_TIMEOUT_MS,
} from '../../src/app/data/storage-gate';
import { openDatabase } from '../../src/app/data/db';

vi.mock('../../src/app/data/db', () => ({ openDatabase: vi.fn() }));

/** Rebuilds the window stub with a working (or throwing) localStorage. */
function stubWindow(localStorageImpl: Partial<Storage> = {}): void {
  const store: Record<string, string> = {};
  globalThis.window = {
    localStorage: {
      getItem: (key: string) => store[key] ?? null,
      setItem: (key: string, value: string) => {
        store[key] = value;
      },
      removeItem: (key: string) => {
        delete store[key];
      },
      ...localStorageImpl,
    },
  } as unknown as Window & typeof globalThis;
}

describe('storage gate', () => {
  beforeEach(() => {
    stubWindow();
    vi.mocked(openDatabase).mockReset();
  });

  it('pins the production timeout at 5 s', () => {
    expect(STORAGE_GATE_TIMEOUT_MS).toBe(5_000);
  });

  it('passes when localStorage works and the database opens', async () => {
    vi.mocked(openDatabase).mockResolvedValue({} as never);
    await expect(checkStorage()).resolves.toEqual({ ok: true });
    // The gate opens the database exactly once — that single open is the
    // one the app later reuses (pinned for real in the integration case).
    expect(openDatabase).toHaveBeenCalledTimes(1);
    // The probe cleans up after itself.
    expect(window.localStorage.getItem('swipe-storage-gate-probe')).toBeNull();
  });

  it('a throwing removeItem does not fail the gate — cleanup is best-effort', async () => {
    stubWindow({
      removeItem: () => {
        throw new Error('removal blocked');
      },
    });
    vi.mocked(openDatabase).mockResolvedValue({} as never);
    await expect(checkStorage()).resolves.toEqual({ ok: true });
    // The probe key lingers — harmless, the next run overwrites it.
    expect(window.localStorage.getItem('swipe-storage-gate-probe')).toBe('1');
  });

  it('fails with reason "storage" when the localStorage probe throws', async () => {
    stubWindow({
      setItem: () => {
        throw new Error('storage is disabled');
      },
    });
    vi.mocked(openDatabase).mockResolvedValue({} as never);
    await expect(checkStorage()).resolves.toEqual({ ok: false, reason: 'storage' });
    // The strict probe comes first — the database open never runs.
    expect(openDatabase).not.toHaveBeenCalled();
  });

  it('fails with reason "database" when the open rejects (missing indexedDB)', async () => {
    vi.mocked(openDatabase).mockRejectedValue(new TypeError('indexedDB is not defined'));
    await expect(checkStorage()).resolves.toEqual({ ok: false, reason: 'database' });
  });

  it('fails with reason "database" when the open hangs past the timeout', async () => {
    // A never-settling open (the blocked-upgrade / platform-hang shape) —
    // the race must declare failure at the injected timeout, not hang.
    vi.mocked(openDatabase).mockReturnValue(new Promise(() => {}) as never);
    await expect(checkStorage(50)).resolves.toEqual({ ok: false, reason: 'database' });
  });

  it('never rejects — a synchronous throw from the open lands in the result', async () => {
    vi.mocked(openDatabase).mockImplementation(() => {
      throw new Error('synchronous explosion');
    });
    await expect(checkStorage()).resolves.toEqual({ ok: false, reason: 'database' });
  });

  it('warms the real connection — the app reuses the gate\'s open', async () => {
    // Integration case (runs last, so the doUnmock cannot disturb the
    // mocked matrix above): the real openDatabase against fake-indexeddb.
    // The gate's successful open must populate the db.ts cache, so the
    // app's later reads reuse that connection instead of opening again.
    vi.doUnmock('../../src/app/data/db');
    const gate = await import('../../src/app/data/storage-gate');
    const db = await import('../../src/app/data/db');
    await db.closeDatabase();
    await expect(gate.checkStorage()).resolves.toEqual({ ok: true });
    // Same cached promise on a second open — the cache is warm.
    const first = db.openDatabase();
    const second = db.openDatabase();
    expect(second).toBe(first);
    await db.closeDatabase();
  });
});