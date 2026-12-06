/**
 * Storage gate — the pre-boot availability check (R4, D84).
 *
 * The app keeps everything in the browser (IndexedDB for data and
 * images, a pinch of localStorage for mode/key prefs). A browser that
 * blocks or hangs storage would otherwise boot into a silently broken
 * state, so main.ts runs this check BEFORE bootstrapping: on failure the
 * full-screen GateCardComponent explains how to fix it instead of the
 * app.
 *
 * The check is deliberately strict where storage.ts is lenient: a probe
 * write to localStorage (private modes throw there, storage.ts swallows
 * the error) and the REAL database open raced against a timeout — that
 * one race covers all three database failure shapes: a missing
 * `indexedDB` (the open rejects), an upgrade blocked by a stale tab's
 * connection (no event ever fires) and any platform hang.
 */
import { openDatabase } from './db';

/** How long the database open may take before the gate declares failure. */
export const STORAGE_GATE_TIMEOUT_MS = 5_000;

export type StorageGateResult =
  | { ok: true }
  | { ok: false; reason: 'storage' | 'database' };

/**
 * Runs the two probes. Never rejects — every failure shape lands in the
 * `{ ok: false }` result. On success the database connection stays
 * cached in db.ts, so the app reuses it instead of reopening.
 */
export async function checkStorage(
  timeoutMs: number = STORAGE_GATE_TIMEOUT_MS,
): Promise<StorageGateResult> {
  // localStorage probe — strict on purpose (see file header). A failed
  // WRITE means storage is blocked; a failed cleanup does not (the key
  // is a constant, the next run simply overwrites it).
  const probeKey = 'swipe-storage-gate-probe';
  try {
    window.localStorage.setItem(probeKey, '1');
  } catch {
    return { ok: false, reason: 'storage' };
  }
  try {
    window.localStorage.removeItem(probeKey);
  } catch {
    // Best-effort cleanup — a lingering probe key is harmless.
  }

  // The real openDatabase() path — a success here also warms the
  // connection the app reuses. The race turns rejects and hangs into the
  // same failure result.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      openDatabase(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error('storage gate: database open timed out'));
        }, timeoutMs);
      }),
    ]);
    return { ok: true };
  } catch {
    return { ok: false, reason: 'database' };
  } finally {
    clearTimeout(timer);
  }
}