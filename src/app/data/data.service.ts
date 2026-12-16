/**
 * Data service — the app's single source of truth.
 *
 * Browser-only: all user data lives in the browser's IndexedDB (db.ts).
 * The app starts empty (D73 — no seed): every pool is filled through the
 * paste-import contract (§6 item 4). The service owns the swipe session,
 * persists every decision as one atomic IndexedDB transaction and exposes
 * everything as signals for the UI. UI components delegate all data work
 * here.
 *
 * R7 (D86–D90): ONE generic item model, ONE group space. Categories and
 * families are gone — a group is a free-form KEY the agent chose, and the
 * app remembers the active one (`swipe-group`). The generic adapter
 * (adapter.ts) projects the state onto the `app|groups|` sections; this
 * service stays about the mechanics (session, queue, generation guard).
 *
 * Concurrency: every `load()` bumps a generation counter; a load whose
 * generation is stale (a key switch happened while it was in flight) bails
 * before touching state — so a slow load can never overwrite a newer
 * key's data.
 */

import { Injectable, OnDestroy, signal, computed, inject } from '@angular/core';
import {
  SwipeItem,
  SwipeSession,
  SwipeDecision,
  ModeState,
  buildPool,
  createSession,
  genericMode,
  itemName,
  itemIdentity,
  normalizeName,
} from '../core';
import type { AppView } from './adapter';
import { genericAdapter } from './adapter';
import { getSection, readSections, writeSections, sectionId, SECTION, type SectionWrite } from './db';
import {
  parsePastePayload,
  mergeImportedItems,
  importDedupKey,
  type PasteImportPlan,
  type PasteImportErrorCode,
} from './paste-import';
import { buildBrief, serializeBrief } from './brief';
import { composeChatPrompt, type ChatPromptVariant } from './chat-prompt';
import { createSerialQueue } from './import-queue';
import { getStoredGroup, setStoredGroup, clearStoredGroup } from './storage';
import {
  deleteKeys,
  resetProgress,
  countKeyDeletion,
  countProgressReset,
  type DeleteOp,
  type DeleteOutcome,
} from './delete';
import { STRINGS, type AppStrings } from '../i18n/strings';
import { allItemPoolsEmpty } from './first-visit';
import { UiService } from '../ui/ui.service';

export type { DeleteOp };

/**
 * The flowing app state (REQUIREMENTS.md §3–4). `session` and `cache` live
 * outside the signal (a closure-based state machine and a mutable cache);
 * every mutation bumps `_revision` so the derived computeds recompute.
 */
export interface AppState {
  /** The active group key. */
  activeKey: string | null;
  /** The group-context notes (groupContext section), keyed like the pools. */
  contextMap: Record<string, string>;
  currentMap: Record<string, SwipeItem[]>;
  suggestedMap: Record<string, SwipeItem[]>;
  likedMap: Record<string, SwipeItem[]>;
  currentCards: SwipeItem[];
  suggested: SwipeItem[];
  liked: SwipeItem[];
  undoStack: Array<{ name: string; index: number }>;
  animating: boolean;
  zoomed: boolean;
  wasZoomed: boolean;
  loading: boolean;
  error: { title: string; message: string } | null;
}

/**
 * A picker entry, ready to render (chip + menu).
 */
export interface PickerItem {
  key: string;
  label: string;
  meta: string;
  initials: string;
  active: boolean;
}

/**
 * The result of a paste import (contract 4). Failures carry a stable,
 * locale-neutral error code — the paste UI maps codes to strings.
 */
export type PasteImportOutcome =
  | {
      ok: true;
      /** Items actually appended to current[key] (after all dedup). */
      imported: number;
      /** Items dropped: unusable, payload-internal dupes, existing-key dupes, overflow. */
      skipped: number;
      /** Imported items that were already swiped: they land in current[key]
       *  but stay out of the session (D46), so the result can name them. */
      swipedAdded: number;
      key: string;
      /** True when the view switched to the imported key. */
      contextSwitched: boolean;
    }
  | { ok: false; error: PasteImportErrorCode };

/**
 * The result of a delete operation. Failures carry a stable,
 * locale-neutral error code — the data dialog maps codes to strings
 * (the paste import's pattern):
 *
 * - `busy`           — a fly-off or a load is/was in flight (K2.5)
 * - `no-key`         — the op needs an active key and there is none
 * - `storage-failed` — the IDB read/commit failed
 */
export type DeleteOperationOutcome =
  | { ok: true; outcome: DeleteOutcome }
  | { ok: false; error: 'busy' | 'no-key' | 'storage-failed' };

/**
 * The swipe delay (ms) — matches the stage fly-off transition (0.34s).
 */
export const SWIPE_MS = 340;

/**
 * Toast lifetime (ms) — long enough to read, short enough to stay calm.
 */
export const TOAST_MS = 2400;

/**
 * The fill dialog's jump delay (ms, D104): the toast's progress bar fills
 * over exactly this span, and the ChatGPT tab opens when it finishes. Must
 * stay below TOAST_MS so the toast outlives the jump — a unit test pins it.
 */
export const JUMP_DELAY_MS = 2000;

/**
 * A toast entry — the list is replaced (not appended), so `@for … track id`
 * re-creates the DOM node and the enter animation replays on every message.
 */
export interface Toast {
  message: string;
  id: number;
  /**
   * Progress-bar fill time (ms, D104) — only the fill dialog's jump toast
   * carries it. The UI renders a decorative bar that fills over exactly
   * this span, visualising the delay until the ChatGPT tab opens; the
   * inline animation duration IS this value, so bar and timer never drift.
   */
  progressMs?: number;
}

/** The picker meta stub cap (plan step 11: first ~60 chars + ellipsis). */
const PICKER_META_MAX = 60;

/**
 * The picker meta stub: the group note, truncated to ~60 characters with an
 * ellipsis (plan step 11). Empty/absent notes yield '' (the chip hides it).
 */
function contextStub(context: string | undefined): string {
  const text = String(context ?? '').trim();
  if (!text) return '';
  return text.length > PICKER_META_MAX ? text.slice(0, PICKER_META_MAX).trimEnd() + '…' : text;
}

/**
 * The picker initials: the first letter of the first alphanumeric word
 * (plan step 11). A URL key like `https://…` degrades to `H` — accepted,
 * the key itself stays visible as the label.
 */
function keyInitials(key: string): string {
  const words = String(key).split(/[^a-zA-Z0-9]+/).filter(Boolean);
  const first = words[0];
  return first ? first.charAt(0).toUpperCase() : '?';
}

/**
 * The picker candidate keys: every key whose current or suggested list
 * carries items (sorted), plus the active key when it carries nothing yet.
 */
function candidateKeys(
  currentMap: Record<string, SwipeItem[]>,
  suggestedMap: Record<string, SwipeItem[]>,
  activeKey: string | null,
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const consider = (key: string): void => {
    if (!seen.has(key)) {
      seen.add(key);
      out.push(key);
    }
  };
  const addFilled = (map: Record<string, SwipeItem[]>): void => {
    for (const key of Object.keys(map)) {
      const list = map[key];
      if (Array.isArray(list) && list.length > 0) consider(key);
    }
  };
  addFilled(currentMap);
  addFilled(suggestedMap);
  out.sort((a, b) => a.localeCompare(b));
  if (activeKey && !seen.has(activeKey)) out.push(activeKey);
  return out;
}

/**
 * The active-group list each SINGLE-LIST context variant steers from
 * (D101) — the append frame hands the group's current pool, the panel
 * variants their own list. A Record, so a fifth single-list variant is a
 * compile error until it names its list. `drained` (D102) steers from TWO
 * lists (swiped + liked) and is read directly in `jumpToChatGpt`.
 */
const JUMP_LISTS: Record<
  Exclude<ChatPromptVariant, 'new-group' | 'drained'>,
  (s: AppState) => SwipeItem[]
> = {
  group: (s) => s.currentCards,
  liked: (s) => s.liked,
  suggested: (s) => s.suggested,
};

@Injectable({ providedIn: 'root' })
export class DataService implements OnDestroy {
  private readonly ui = inject(UiService);

  /* ── reactive state ─────────────────────────────────────────── */
  private readonly _state = signal<AppState>(this.getInitialState());
  readonly state = this._state.asReadonly();

  private readonly _revision = signal(0);

  /**
   * First-visit detection (REQUIREMENTS.md §2): null while checking, true
   * when NO item pool (current, suggested, liked) carries an item under
   * any key (the how-to card shows, D95), false otherwise. Set once at
   * boot and refreshed after every successful paste import and delete —
   * a reactive derivation from the real pools (design §4.3).
   */
  private readonly _firstVisit = signal<boolean | null>(null);
  readonly firstVisit = this._firstVisit.asReadonly();

  private readonly _toasts = signal<Toast[]>([]);
  readonly toasts = this._toasts.asReadonly();

  /* ── non-signal internals ───────────────────────────────────── */
  private _session: SwipeSession | null = null;
  private _swipeTimer: ReturnType<typeof setTimeout> | null = null;
  private _toastTimer: ReturnType<typeof setTimeout> | null = null;
  private _toastCounter = 0;
  /** Bumped on every load(); stale loads bail out of their continuations. */
  private _loadGen = 0;
  /**
   * Paste imports run one at a time through this queue (design §2.5); each
   * import task waits for the latest swipe persist before reading IndexedDB,
   * so a late-committing swipe can never clobber (or be clobbered by) an
   * import commit (K2.3).
   */
  private readonly _importQueue = createSerialQueue();
  /** The most recent persist promise — imports await it before reading. */
  private _persistInFlight: Promise<void> = Promise.resolve();
  /**
   * Imports or deletes queued or running (W1). decide()/undo() stand down
   * while this is non-zero: their fire-and-forget persists would otherwise
   * race the task's read-modify-write cycle and could commit stale lists
   * over the task commit (the K2.3 clobber, residual window).
   */
  private _pendingTasks = 0;

  constructor() {
    // Best-effort persistent storage (REQUIREMENTS §6 item 2): asks the browser
    // not to evict the database under storage pressure. Silent — a denied
    // or missing API only means the documented eviction risk stays.
    globalThis.navigator?.storage?.persist?.()?.catch(() => {});
  }

  /* ── derived state ──────────────────────────────────────────── */
  /** The app strings (R7: ONE English table, D89). */
  readonly strings = computed<AppStrings>(() => STRINGS);

  readonly currentKey = computed<string | null>(() => this._state().activeKey);

  readonly currentCard = computed<SwipeItem | null>(() => {
    this._revision();
    return this._session ? this._session.current() : null;
  });

  readonly currentCardName = computed<string>(() => {
    const card = this.currentCard();
    return card ? itemName(card) : '';
  });

  readonly remaining = computed<number>(() => {
    this._revision();
    return this._session ? this._session.remaining() : 0;
  });

  readonly total = computed<number>(() => {
    this._revision();
    return this._session ? this._session.total() : 0;
  });

  readonly isEmpty = computed<boolean>(() => {
    this._revision();
    return !!this._session && this._session.isEmpty();
  });

  readonly progress = computed(() => {
    const total = this.total();
    const remaining = this.remaining();
    const done = total - remaining;
    return {
      done,
      total,
      percent: total > 0 ? Math.round((done / total) * 100) : 0,
    };
  });

  readonly liked = computed<SwipeItem[]>(() => this._state().liked);
  readonly suggested = computed<SwipeItem[]>(() => this._state().suggested);
  readonly currentCards = computed<SwipeItem[]>(() => this._state().currentCards);
  readonly likedCount = computed<number>(() => this._state().liked.length);
  readonly suggestedCount = computed<number>(() => this._state().suggested.length);

  readonly animating = computed<boolean>(() => this._state().animating);
  readonly zoomed = computed<boolean>(() => this._state().zoomed);
  readonly loading = computed<boolean>(() => this._state().loading);
  readonly error = computed<{ title: string; message: string } | null>(() => this._state().error);

  /**
   * The empty state's group item count (plan step 12, N13): liked vs
   * rejected of the active group — the meta-based summary variants are
   * gone with the families.
   */
  readonly emptySummary = computed<string>(() => {
    const liked = this.likedCount();
    const rejected = Math.max(0, this.suggestedCount() - liked);
    return STRINGS.emptySummary(liked, rejected);
  });

  readonly pickerItems = computed<PickerItem[]>(() => {
    const s = this._state();
    return candidateKeys(s.currentMap, s.suggestedMap, s.activeKey).map((key) =>
      this.pickerEntry(s, key),
    );
  });

  readonly pickerChip = computed<PickerItem | null>(() => {
    const key = this.currentKey();
    if (!key) return null;
    return this.pickerEntry(this._state(), key);
  });

  /**
   * The picker renders only while there is something to switch
   * (REQUIREMENTS §3.10): a single filled group — the common agent case —
   * shows no picker button at all.
   */
  readonly pickerVisible = computed<boolean>(() => this.pickerItems().length > 1);

  /* ── lifecycle ──────────────────────────────────────────────── */
  ngOnDestroy(): void {
    this.clearSwipeTimer();
    if (this._toastTimer) clearTimeout(this._toastTimer);
  }

  private getInitialState(): AppState {
    return {
      activeKey: null,
      contextMap: {},
      currentMap: {},
      suggestedMap: {},
      likedMap: {},
      currentCards: [],
      suggested: [],
      liked: [],
      undoStack: [],
      animating: false,
      zoomed: false,
      wasZoomed: false,
      loading: false,
      error: null,
    };
  }

  /**
   * Builds the plain object view the adapter reads from. Reads only —
   * key mutation goes through switchKey.
   */
  private appView(): AppView {
    const s = this._state();
    return {
      activeKey: s.activeKey,
      currentMap: s.currentMap,
      suggestedMap: s.suggestedMap,
      likedMap: s.likedMap,
      currentCards: s.currentCards,
      suggested: s.suggested,
      liked: s.liked,
    };
  }

  private pickerEntry(s: AppState, key: string): PickerItem {
    return {
      key,
      label: key,
      meta: contextStub(s.contextMap[key]),
      initials: keyInitials(key),
      active: key === s.activeKey,
    };
  }

  /* ── loading ────────────────────────────────────────────────── */

  /**
   * One-shot boot check: reads every item pool and flags the how-to state
   * when none of them carries an item. The app starts with an empty
   * database (D73 — no seed import), so a fresh browser lands on the how-to
   * card by design. Fail open: if the check itself cannot run (a read fails
   * mid-boot), the flag settles to false — the normal app renders, and the
   * load surfaces the real error. The screen must never stay in the silent
   * logo-only state.
   */
  async checkFirstVisit(): Promise<void> {
    if (this._firstVisit() !== null) return; // already checked this page load
    await this.computeFirstVisit();
  }

  /**
   * Reads every item pool (ONE readonly snapshot — readSections) and sets
   * the flag. Called once at boot (checkFirstVisit) and after every
   * successful paste-import and delete commit (design §4.3 — the flag is a
   * REACTIVE derivation from the real pools, not a stale one-shot: the
   * start card must not survive a fill, and a no-op import must not
   * dismiss it either). Swipe persists deliberately do NOT refresh: every
   * swipe lands in suggested, so a swipe can never bring the card into
   * play mid-session (D95), and the boot check recomputes on the next load
   * anyway.
   *
   * Fail open: a failed read settles the flag to false — the normal app
   * renders and the load surfaces the real error; the screen must never
   * stay in the silent logo-only state, nor strand on the how-to card.
   */
  private async computeFirstVisit(): Promise<void> {
    try {
      // One readonly transaction over the three item pools — a consistent
      // snapshot: the card is due only when every pool is empty, so a
      // drained current with history in suggested/liked is not a first
      // visit (D95).
      const currentId = sectionId(SECTION.current);
      const suggestedId = sectionId(SECTION.suggested);
      const likedId = sectionId(SECTION.liked);
      const pools = await readSections([currentId, suggestedId, likedId]);
      this._firstVisit.set(
        allItemPoolsEmpty(pools.get(currentId), pools.get(suggestedId), pools.get(likedId)),
      );
    } catch {
      this._firstVisit.set(false); // fail open — see doc
    }
  }

  /**
   * Loads the data for the active group. Called on init and after any key
   * switch. Errors surface through the `error` signal.
   *
   * Concurrent calls are serialized by generation: only the newest load may
   * write state (an in-flight older load bails as soon as it notices).
   */
  async load(): Promise<void> {
    const gen = ++this._loadGen;
    this._state.update((s) => ({ ...s, loading: true, error: null }));
    try {
      await this.loadGroup(gen);
    } catch (err: any) {
      if (gen !== this._loadGen) return; // superseded — a newer load owns the state
      this._state.update((s) => ({
        ...s,
        error: { title: STRINGS.overlayTitle, message: String((err && err.message) || err) },
      }));
    } finally {
      if (gen === this._loadGen) {
        this._state.update((s) => ({ ...s, loading: false }));
      }
    }
  }

  private async loadGroup(gen: number): Promise<void> {
    // Four section reads: the three pools + the group-context notes.
    const [current, suggested, liked, context] = await Promise.all([
      getSection<SwipeItem[]>(SECTION.current),
      getSection<SwipeItem[]>(SECTION.suggested),
      getSection<SwipeItem[]>(SECTION.liked),
      getSection<string>(SECTION.groupContext),
    ]);
    if (gen !== this._loadGen) return; // superseded mid-flight

    const currentMap = current ?? {};
    const suggestedMap = suggested ?? {};
    const likedMap = liked ?? {};
    const contextMap = context ?? {};

    // The groups are the keys of the current section — a key only exists
    // once an import landed items for it (M1: nothing else creates keys).
    const keys = Object.keys(currentMap);
    if (!keys.length) {
      throw new Error(
        'No group loaded yet — ask your AI agent for a JSON payload and paste it into the app.'
      );
    }

    let activeKey = this._state().activeKey;
    if (!activeKey || keys.indexOf(activeKey) === -1) {
      const stored = getStoredGroup();
      // The stale key is excluded from the candidate view (activeKey: null),
      // so the fallback can never re-select a key without data.
      const candidates = candidateKeys(currentMap, suggestedMap, null);
      const fallback = candidates[0] || keys.slice().sort()[0];
      // Only continue a stored key while it still carries swipable data:
      // an emptied group must not win over a data-carrying one — that would
      // strand the user on an empty "All done".
      activeKey = stored && candidates.indexOf(stored) !== -1 ? stored : fallback;
    }

    const currentCards = Array.isArray(currentMap[activeKey]) ? currentMap[activeKey].slice() : [];
    const suggestedList = Array.isArray(suggestedMap[activeKey])
      ? suggestedMap[activeKey].slice()
      : [];
    const likedList = Array.isArray(likedMap[activeKey]) ? likedMap[activeKey].slice() : [];

    this._state.update((s) => ({
      ...s,
      contextMap,
      currentMap,
      suggestedMap,
      likedMap,
      activeKey,
      currentCards,
      suggested: suggestedList,
      liked: likedList,
      undoStack: [],
    }));
    this.buildSession();
  }

  /**
   * (Re)builds the swipe session from the current cards minus the
   * exclusion sets. Resets the undo stack. Called after every load.
   */
  private buildSession(): void {
    const s = this._state();
    this._state.update((st) => ({ ...st, undoStack: [] }));
    // D86: identity-based exclusion — same-name items with distinct ids
    // stay distinct in the pool. `suggested` is the full block-list (liked
    // items stay in it), so it covers the liked exclusion too.
    const pool = buildPool(s.currentCards, { suggested: s.suggested });
    this._session = createSession(pool);
    this._revision.update((v) => v + 1);
  }

  /* ── persistence ────────────────────────────────────────────── */
  /**
   * Persists the active key's current/suggested/liked lists as ONE
   * IndexedDB transaction — the three sections commit together or not at
   * all. Failures surface as a toast (never block the UI); a full disk
   * gets a dedicated hint.
   *
   * Returns the persist promise and tracks it in `_persistInFlight`: the
   * paste import awaits the latest in-flight persist before reading IDB,
   * closing the swipe-import clobber window (K2.3).
   */
  private persist(): Promise<void> {
    const writes = genericAdapter.buildWrites(this.appView());
    // No active key → no writes (NEVER a write with empty data — that
    // would wipe the section for every key).
    if (!writes.length) return Promise.resolve();
    const pending = writeSections(writes).catch((err: any) => {
      const quota = err && err.name === 'QuotaExceededError';
      this.showToast(
        quota ? STRINGS.saveFailedQuota : STRINGS.saveFailed(String((err && err.message) || err))
      );
    });
    this._persistInFlight = pending;
    return pending;
  }

  /* ── swipe ──────────────────────────────────────────────────── */
  /**
   * Decides the current item (like / nope): advances the session, prunes
   * the current list, updates suggested/liked, persists, and renders the
   * next item after the fly-off animation. Returns false when the decision
   * was not consumed (busy / empty pool) so callers can undo side effects.
   */
  decide(decision: SwipeDecision): boolean {
    const s = this._state();
    // W1: stand down while a paste import or delete is queued/running —
    // this decision's persist would otherwise race the task's commit.
    if (s.animating || this._pendingTasks > 0) return false;
    const session = this._session;
    if (!session) return false;
    const card = session.current();
    if (!card) return false;
    // D86: the swiped item's identity — same-name items with distinct ids
    // must remove the EXACT swiped copy from currentCards.
    const cardIdentity = itemIdentity(card);

    const wasZoomed = s.wasZoomed;

    let result;
    this._state.update((st) => ({ ...st, animating: true, wasZoomed: false }));
    try {
      result = session.swipe(decision);
    } catch (err) {
      // e.g. a non like/nope decision — never leave the app wedged.
      this._state.update((st) => ({ ...st, animating: false, wasZoomed }));
      return false;
    }
    if (!result) {
      this._state.update((st) => ({ ...st, animating: false, wasZoomed }));
      return false;
    }

    const resultName = result.card;
    const state = this._state();
    const originalIndex = state.currentCards.findIndex(
      (entry) => itemIdentity(entry) === cardIdentity
    );

    const modeState: ModeState = {
      version: 1,
      suggested: state.suggested,
      liked: state.liked,
    };
    const next = genericMode.applySwipe(modeState, card, decision);

    this._state.update((st) => ({
      ...st,
      undoStack: [...st.undoStack, { name: resultName, index: originalIndex }],
      // Remove exactly the swiped copy (by index), not every same-named
      // entry: hand-edited duplicates must not lose copies on a swipe —
      // undo re-inserts a single item (review finding).
      currentCards: st.currentCards.filter((_, i) => i !== originalIndex),
      suggested: next.suggested,
      liked: next.liked,
    }));
    this._revision.update((v) => v + 1);

    this.persist();

    this.clearSwipeTimer();
    this._swipeTimer = setTimeout(() => {
      this._swipeTimer = null;
      this._state.update((st) => ({ ...st, animating: false }));
      this._revision.update((v) => v + 1);
      // Re-zoom the next item — but never toggle shut a zoom the user
      // opened by hand during the fly-off (review finding).
      if (wasZoomed && !this._state().zoomed && this._session && !this._session.isEmpty()) {
        this.toggleZoom();
      }
    }, SWIPE_MS);
    return true;
  }

  /**
   * Undoes the most recent swipe: restores the item to its original
   * position in the current list and removes it from suggested/liked.
   */
  undo(): void {
    const s = this._state();
    // W1: stand down while a task is queued or running (same race as
    // decide — this undo's persist would otherwise race the task).
    if (s.animating || this._pendingTasks > 0) return;
    const session = this._session;
    if (!session) return;

    const card = session.undo();
    if (!card) {
      this.showToast(STRINGS.undoNothing);
      return;
    }

    const cardName = itemName(card);
    const normalized = normalizeName(cardName);
    // The undo stack's name guard stays name-based (entries carry the
    // swiped NAME), but the suggested/liked cleanup runs on identity —
    // so undoing one same-name item never removes the other's bookkeeping.
    const cardIdentity = itemIdentity(card);
    const state = this._state();
    const entry = state.undoStack[state.undoStack.length - 1];
    const undoStack = state.undoStack.slice(0, -1);
    const currentCards = state.currentCards.slice();
    const insertIndex =
      entry && normalizeName(entry.name) === normalized
        ? Math.min(entry.index, currentCards.length)
        : currentCards.length;
    currentCards.splice(insertIndex, 0, card);

    // Compare identities so whitespace variants in hand-edited data cannot
    // leave a ghost entry behind in suggested/liked.
    this._state.update((st) => ({
      ...st,
      undoStack,
      currentCards,
      suggested: st.suggested.filter((item) => itemIdentity(item) !== cardIdentity),
      liked: st.liked.filter((item) => itemIdentity(item) !== cardIdentity),
    }));
    this._revision.update((v) => v + 1);

    this.persist();
    this.showToast(STRINGS.undoToast(cardName));
  }

  private clearSwipeTimer(): void {
    if (this._swipeTimer) {
      clearTimeout(this._swipeTimer);
      this._swipeTimer = null;
    }
  }

  /* ── zoom ───────────────────────────────────────────────────── */
  toggleZoom(): void {
    if (this._state().zoomed) {
      this.closeZoom();
      return;
    }
    const session = this._session;
    if (!session || !session.current()) return;
    this._state.update((st) => ({ ...st, zoomed: true }));
  }

  closeZoom(): void {
    this._state.update((st) => ({ ...st, zoomed: false }));
  }

  /* ── key switching ──────────────────────────────────────────── */
  /**
   * Switches the active group. The switch resets transient state,
   * remembers the key (`swipe-group`) and reloads the group's data.
   */
  async switchKey(key: string): Promise<void> {
    if (key === this.currentKey()) return;
    this.closeOverlays();
    this.resetTransient();
    setStoredGroup(key);
    this._state.update((s) => ({
      ...s,
      activeKey: key,
      animating: false,
      zoomed: false,
      wasZoomed: false,
    }));
    await this.load();
  }

  /** Closes panels / preview / picker when the key switches. */
  private closeOverlays(): void {
    this.ui.closePanels();
    this.ui.hidePreview();
    this.ui.setPickerMenuOpen(false);
  }

  /** Clears timers and session before a reload (key switch). */
  private resetTransient(): void {
    this.clearSwipeTimer();
    this._session = null;
    this._revision.update((v) => v + 1);
  }

  /* ── paste import (contract 4, R7) ──────────────────────────── */
  /**
   * Imports a pasted agent payload (design §2.5). The sequence:
   *
   * 1. parse + validate (pure — a malformed paste never touches the queue),
   * 2. gate: refuse while a fly-off or a load is in flight (K2.5),
   * 3. serialize through the import queue; each task awaits the latest
   *    swipe persist, takes an atomic IDB snapshot, merges append-only
   *    (D46/D86), commits ONE transaction and mirrors the merge into the
   *    in-memory state IN THE SAME TASK — before the queue lock frees — so
   *    no later persist can clobber the import with stale state (K2.3),
   * 4. switch the view to the imported key so the items become visible
   *    without a reload (D61),
   * 5. the live signals re-render stage/picker (no reload anywhere).
   *
   * The session-local undo stack resets on a key switch (the switch
   * reloads) — accepted: importing is an explicit user action (K2.4).
   */
  async importPaste(text: string): Promise<PasteImportOutcome> {
    const parsed = parsePastePayload(text);
    if (!parsed.ok) return parsed;

    // Gate (K2.5): a decision mid-fly-off or a load mid-flight would race
    // the commit — ask the user to wait it out instead. Re-checked at task
    // start too (the state can change while the task waits in the queue).
    const s = this._state();
    if (s.animating || s.loading) return { ok: false, error: 'busy' };

    // W2: capture the active key at ENQUEUE time and hand it to the task —
    // revealImportedKey must not override a key switch the user makes while
    // the task waits in the queue or runs (the task re-checks it after the
    // commit and stands down on a mismatch).
    const keyAtEnqueue = this.currentKey();

    // W1: decide/undo stand down while an import is queued or running.
    this._pendingTasks += 1;
    try {
      return await this._importQueue(() => this.runPasteImport(parsed.plan, keyAtEnqueue));
    } finally {
      this._pendingTasks -= 1;
    }
  }

  /**
   * One queued import task: read snapshot → merge → commit → state mirror
   * → reveal. Runs only inside `_importQueue`, one import at a time.
   *
   * @param keyAtEnqueue - the active key captured at enqueue time (W2);
   * the post-commit guard stands the mirror/reveal down if the user has
   * switched key since.
   */
  private async runPasteImport(
    plan: PasteImportPlan,
    keyAtEnqueue: string | null,
  ): Promise<PasteImportOutcome> {
    try {
      // Gate re-check (W1/W2): the enqueue-time gate went stale while the
      // task waited in the queue — a fly-off or load that started since
      // must not race the commit.
      const gate = this._state();
      if (gate.animating || gate.loading) return { ok: false, error: 'busy' };

      // Wait for the latest swipe persist before reading IDB — a persist
      // still committing at read time would otherwise land AFTER the import
      // and overwrite the merged list with pre-import state (K2.3). With
      // decide/undo standing down (W1), no NEW persist can start in the
      // remaining window.
      await this._persistInFlight;

      // Atomic snapshot: the current section + the group-context section
      // (D75). The registration TEMPLATE is fetched regardless of
      // plan.items: even an empty import must be able to recognize a known
      // key, while the WRITE path below stays gated on plan.registration
      // (M1: an empty import never CREATES a key).
      const currentId = sectionId(SECTION.current);
      const suggestedId = sectionId(SECTION.suggested);
      const contextId = sectionId(SECTION.groupContext);
      const readIds = [currentId, suggestedId, contextId];
      for (const reg of genericAdapter.importRegistration(plan.key)) {
        const id = sectionId(reg.section);
        if (readIds.indexOf(id) === -1) readIds.push(id);
      }
      const snapshot = await readSections(readIds);

      const currentRecord = snapshot.get(currentId) ?? {};
      const existingList = Object.hasOwn(currentRecord, plan.key)
        ? (currentRecord[plan.key] as SwipeItem[])
        : [];
      const existing = Array.isArray(existingList) ? existingList : [];

      // Append-only merge; dedup against current[key] ONLY (D46).
      const { merged, skipped } = mergeImportedItems(existing, plan.items, importDedupKey);
      const imported = merged.length - existing.length;

      // D46 honesty: swiped identities never re-enter the session, so a
      // re-import of swiped items lands in current[key] yet stays invisible.
      // Count them here so the result message can name them. The block list
      // comes from IDB — the source the session (and a key-switch reload)
      // builds from; the in-memory suggestedMap is stale after swipes.
      const suggestedRecord = snapshot.get(suggestedId) ?? {};
      const suggestedList = Object.hasOwn(suggestedRecord, plan.key)
        ? (suggestedRecord[plan.key] as SwipeItem[])
        : [];
      const swipedIdentities = new Set(
        (Array.isArray(suggestedList) ? suggestedList : []).map((item) =>
          itemIdentity(item)
        )
      );
      const swipedAdded = merged
        .slice(existing.length)
        .filter((item) => swipedIdentities.has(itemIdentity(item))).length;

      // Build the commit: current list (when items were added) + key
      // registration (only containers missing the key — a section write
      // replaces the whole record, so existing records merge in) + group
      // context (only when the paste SETS one — D75 preserve-if-absent).
      const writes: SectionWrite<unknown>[] = [];
      if (imported > 0) {
        writes.push({
          section: SECTION.current,
          data: { ...currentRecord, [plan.key]: merged },
        });
      }
      for (const reg of plan.registration) {
        const existingRecord = snapshot.get(sectionId(reg.section));
        for (const [regKey, regValue] of Object.entries(reg.data)) {
          if (existingRecord && Object.hasOwn(existingRecord, regKey)) continue;
          writes.push({
            section: reg.section,
            data: { ...(existingRecord ?? {}), [regKey]: regValue },
          });
        }
      }
      // M1: context only for a KNOWN key — an empty import on a new key
      // must not leave a ghost context entry (no key exists to describe).
      // Known = items landed, the key sits in the current record, or the
      // group-context record already carries it.
      const contextRecord = snapshot.get(contextId) ?? {};
      const keyKnown =
        imported > 0 ||
        Object.hasOwn(currentRecord, plan.key) ||
        Object.hasOwn(contextRecord, plan.key);
      if (plan.groupContext !== null && keyKnown) {
        writes.push({
          section: SECTION.groupContext,
          data: { ...contextRecord, [plan.key]: plan.groupContext },
        });
      }

      // Nothing to commit (every item a dupe, no context, key already
      // registered) — a clean no-op, not an error.
      if (!writes.length) {
        return {
          ok: true,
          imported: 0,
          skipped: plan.skipped + skipped,
          swipedAdded: 0,
          key: plan.key,
          contextSwitched: false,
        };
      }

      // IDB commit — ONE transaction (current + registration + context).
      await writeSections(writes);

      // Design §4.3: the pools just changed — recompute the first-visit
      // flag NOW (before the reveal), so the start card's transition keys
      // off the real state even when the key switch below stands down.
      await this.computeFirstVisit();

      // W2: the user switched key mid-task — the commit stands (IDB is
      // correct), but writing the merge into a DIFFERENT key's state would
      // leak keys through currentMap, and revealing would fight their
      // navigation. They land on the import whenever they switch back (the
      // next load reads the commit).
      if (this.currentKey() !== keyAtEnqueue) {
        return {
          ok: true,
          imported,
          skipped: plan.skipped + skipped,
          swipedAdded,
          key: plan.key,
          contextSwitched: false,
        };
      }

      // Mirror the merge into in-memory state IN THE SAME TASK, before the
      // queue lock frees: a persist triggered by the next swipe then builds
      // from the merged lists instead of clobbering the import (K2.3).
      this._state.update((st) => ({
        ...st,
        currentMap: { ...st.currentMap, [plan.key]: merged },
      }));

      const contextSwitched = await this.revealImportedKey(plan, merged);

      return {
        ok: true,
        imported,
        skipped: plan.skipped + skipped,
        swipedAdded,
        key: plan.key,
        contextSwitched,
      };
    } catch {
      return { ok: false, error: 'storage-failed' };
    }
  }

  /**
   * Switches the view onto the imported key so its items become visible
   * (design §2.5.7 — the Regelfall of a first paste from the start card).
   * A different key switches the key (the commit already landed, so the
   * key's load() sees the imported data); the already active key just
   * rebuilds its session. switchKey remembers the key FIRST, so the reload
   * lands on the imported key even when other keys carry data.
   *
   * @param merged - the committed current[key] list (existing + imported),
   * mirrored into the active lists when the key is already active.
   */
  private async revealImportedKey(plan: PasteImportPlan, merged: SwipeItem[]): Promise<boolean> {
    if (plan.key !== this.currentKey()) {
      await this.switchKey(plan.key);
      return true;
    }
    // Same key already active: mirror the merged list into the ACTIVE lists
    // (currentCards is what buildSession and the next persist read — leaving
    // it stale would both hide the import and clobber it, K2.3) and rebuild
    // the session so the new items enter the pool.
    this._state.update((st) => ({ ...st, currentCards: merged.slice() }));
    this.buildSession();
    return false;
  }

  /* ── delete operations (D16/D85) ─────────────────────────────── */
  /**
   * The pre-confirm counts for the dialog (D16): what WOULD the given op
   * remove/restore? Read-only — it awaits in-flight swipe persists first
   * (so the counts match the latest state), then plans against a fresh
   * snapshot without writing. null when the op cannot run right now
   * (busy / no active key) or the read fails — the dialog then confirms
   * without counts; the delete's own outcome carries the true numbers.
   *
   * The counts are advisory: between preview and confirm the state may
   * move (a queued import commits first — the delete waits the same
   * queue), and the task's own outcome is what the result reports.
   */
  async previewDelete(op: DeleteOp): Promise<DeleteOutcome | null> {
    const s = this._state();
    if (s.animating || s.loading) return null;
    const key = this.currentKey();
    if (op !== 'all' && !key) return null;
    try {
      await this._persistInFlight;
      const scopes = genericAdapter.deleteScopes();
      if (op === 'all') return countKeyDeletion(scopes, null);
      if (op === 'progress') return countProgressReset(scopes, key);
      return countKeyDeletion(scopes, key);
    } catch {
      return null; // preview failures never block the delete
    }
  }

  /** Deletes the active key — every section of it (D16). */
  deleteCurrentKey(): Promise<DeleteOperationOutcome> {
    return this.runDelete('key', this.currentKey());
  }

  /** Moves the active key's swiped items back into its pool (D16). */
  resetCurrentProgress(): Promise<DeleteOperationOutcome> {
    return this.runDelete('progress', this.currentKey());
  }

  /** Wipes every key — the app returns to the first-visit how-to (D85). */
  wipeAll(): Promise<DeleteOperationOutcome> {
    return this.runDelete('all', null);
  }

  /**
   * The delete runner — the paste import's discipline, one-to-one
   * (K2.3/K2.5): refuse while a fly-off or a load is in flight, serialize
   * through the SAME queue (an import and a delete must never interleave),
   * count `_pendingTasks` so decide/undo stand down, await the latest
   * swipe persist before reading, commit in the core's ONE transaction —
   * then recompute the first-visit flag and reload the view (the signals
   * ARE the IDB state: stale maps would keep deleted items on screen, and
   * the next swipe persist would clobber the commit).
   *
   * @param key - the active key captured at ENQUEUE time (a key switch
   *   while the task waits in the queue must not retarget it); null for
   *   the wipe-all op.
   */
  private async runDelete(op: DeleteOp, key: string | null): Promise<DeleteOperationOutcome> {
    // Gate (K2.5): a decision mid-fly-off or a load mid-flight would race
    // the commit — ask the user to wait it out. Re-checked at task start.
    const s = this._state();
    if (s.animating || s.loading) return { ok: false, error: 'busy' };
    if (op !== 'all' && !key) return { ok: false, error: 'no-key' };

    // W1: decide/undo stand down while a delete is queued or running.
    this._pendingTasks += 1;
    try {
      return await this._importQueue(() => this.runDeleteTask(op, key));
    } finally {
      this._pendingTasks -= 1;
    }
  }

  /** The queued delete task: persist-wait → commit → recompute → reload. */
  private async runDeleteTask(op: DeleteOp, key: string | null): Promise<DeleteOperationOutcome> {
    // Re-checked at task start (K2.5 — the state can change while the
    // task waits in the queue).
    const s = this._state();
    if (s.animating || s.loading) return { ok: false, error: 'busy' };

    // Wait for the latest swipe persist before reading (K2.3) — the same
    // guard the paste task runs.
    await this._persistInFlight;

    try {
      const scopes = genericAdapter.deleteScopes();
      let outcome: DeleteOutcome;

      if (op === 'all') {
        // ONE transaction across every key (delete.ts). Factory prefs
        // (D85): the remembered group points at data that no longer
        // exists — drop it, the next boot starts clean.
        outcome = await deleteKeys(scopes, null);
        clearStoredGroup();
      } else if (op === 'progress') {
        outcome = await resetProgress(scopes, key);
      } else {
        outcome = await deleteKeys(scopes, key);
        // Stored-preference hygiene (N7): the delete kills the stored group
        // only when it points at the deleted key. (loadGroup falls back to
        // a data-carrying key either way — this keeps the slot clean.)
        if (key !== null && getStoredGroup() === key) clearStoredGroup();
      }

      // Design §4.3 discipline (the paste task's): the pools just changed
      // — recompute the first-visit flag NOW, before the view reload.
      await this.computeFirstVisit();

      // The session was built from the pre-delete pools (and a deleted
      // key's session must not survive at all): close overlays, drop the
      // transient state, reload — the loader picks a data-carrying
      // fallback key when one remains.
      this.closeOverlays();
      this.resetTransient();
      await this.load();

      if (op === 'all' || this._state().error !== null) {
        // Wipe-all: home is the start screen (the fresh flag decides
        // how-to vs app). A key delete that emptied the last group lands
        // the loader's "nothing to swipe" error — the start screen takes
        // over instead of stranding the user on the overlay. (Any OTHER
        // load failure lands here too — home is the safe fallback for a
        // session that could not rebuild.)
        this.ui.reopenModeSelect();
      }
      return { ok: true, outcome };
    } catch {
      return { ok: false, error: 'storage-failed' };
    }
  }

  /* ── copy + toast ───────────────────────────────────────────── */
  /**
   * Copies a single item in the generic copy format (D91: `<name>` per
   * line) — the row-click format (REQUIREMENTS.md §3).
   */
  async copyItem(item: SwipeItem): Promise<void> {
    const name = itemName(item);
    const ok = await writeClipboard(genericMode.formatCopyText([item]));
    this.showToast(ok ? STRINGS.copiedOne(name) : STRINGS.copyFailed);
  }

  async copyLikes(): Promise<void> {
    const liked = this._state().liked;
    if (!liked.length) {
      this.showToast(STRINGS.noLikedToast);
      return;
    }
    const text = genericMode.formatCopyText(liked);
    const ok = await writeClipboard(text);
    this.showToast(ok ? STRINGS.copyToast(liked.length) : STRINGS.copyFailed);
  }

  async copySuggested(): Promise<void> {
    const suggested = this._state().suggested;
    if (!suggested.length) {
      this.showToast(STRINGS.noSuggestedToast);
      return;
    }
    const text = genericMode.formatCopyText(suggested);
    const ok = await writeClipboard(text);
    this.showToast(ok ? STRINGS.copyToast(suggested.length) : STRINGS.copyFailed);
  }

  /**
   * Copies the agent brief (design §3, D59–D72; R7 contract 4, D60) to the
   * clipboard: a self-contained document — the full agent guide, the group
   * note and the four swipe lists of the active key. An agent that receives
   * it needs neither the app nor any server state. No active key → no
   * brief (the start card carries no brief button).
   *
   * Snapshot semantics: the lists are the state AT THE CLICK (state
   * updates replace the arrays, never mutate in place), so a swipe landing
   * during the context read below cannot alter the brief — the group note
   * may come back a breath fresher, which is harmless. The busy guards
   * (loading/animating) live in the button, per design §3.4/M7 — this
   * method stays callable from anywhere and simply copies what it sees.
   */
  async copyBrief(): Promise<void> {
    const key = this.currentKey();
    if (!key) return;
    const s = this._state(); // click-time snapshot — see docblock

    // The group note lives in the groupContext section (D75) — read it
    // fresh. A failed read must not block the brief: the lists come from
    // memory, and a missing note is honest (null), not a reason to refuse.
    let groupContext: string | null = null;
    try {
      const context = await getSection<string>(SECTION.groupContext);
      const raw = context?.[key];
      if (typeof raw === 'string' && raw.trim()) groupContext = raw.trim();
    } catch {
      // fail open — the brief goes out without the note
    }

    const brief = buildBrief({
      key,
      groupContext,
      current: s.currentCards,
      suggested: s.suggested,
      liked: s.liked,
    });
    const ok = await writeClipboard(serializeBrief(brief));
    this.showToast(ok ? STRINGS.briefCopied : STRINGS.copyFailed);
  }

  /**
   * "Ask ChatGPT" jump (D98/D99/D102/D104): composes the prompt for the
   * variant and copies it to the clipboard. Navigation is the CALLER's:
   * the panel/start anchors navigate natively, the fill dialog delays the
   * tab switch behind its toast's progress bar and opens the tab itself
   * (D104) — this method only writes the clipboard and toasts. The
   * clipboard write starts synchronously (transient activation is fresh);
   * the toast degrades honestly on failure. Reports whether the prompt
   * landed in the clipboard (the delayed navigation consumes the boolean
   * only on the failure branch). `progressMs` (D104) marks the success
   * toast with the fill dialog's progress-bar span — the dialog passes
   * JUMP_DELAY_MS, the panel/start jumps pass nothing.
   *
   * Active group only (P2): the composer is handed ONE key's state. The
   * `new-group` variant (start card, D99; the fill dialog's create-group
   * frame, D101; the append frame without an active group, D102) carries no
   * key/items — nothing exists yet. The context variants need the active
   * key and a non-empty list (the panel anchors stand down when empty;
   * these guards are belt-and-braces). The `drained` variant (D102) needs
   * the active key and the group's swiped list; the liked subset rides
   * along as the orientation signal.
   */
  async jumpToChatGpt(variant: ChatPromptVariant, progressMs?: number): Promise<boolean> {
    if (variant === 'new-group') {
      // D99: nothing exists yet — the composer reads no state for this
      // variant, so there is no key or list to read or guard.
      return await this.copyPrompt(composeChatPrompt(variant), progressMs);
    }
    const key = this.currentKey();
    if (!key) return false; // no active group → nothing to steer from
    const s = this._state(); // click-time snapshot
    if (variant === 'drained') {
      // D102: the exhausted group — the swiped list is the steering payload,
      // the liked subset drives the orientation hint. The append frame only
      // emits drained with an exhausted pool (its swiped list is non-empty
      // by construction); this guard is belt-and-braces like the ones below.
      if (!s.suggested.length) return false;
      return await this.copyPrompt(
        composeChatPrompt('drained', { key, items: s.suggested, liked: s.liked }),
        progressMs,
      );
    }
    // The fill dialog's append frame hands the group's current pool (D101);
    // the panel variants hand their own list. All are active-scoped.
    const items = JUMP_LISTS[variant](s);
    if (!items.length) return false; // empty list — anchor stood down; defensive
    // P2: exactly one key's state — the composer never sees another group.
    return await this.copyPrompt(composeChatPrompt(variant, { key, items }), progressMs);
  }

  /**
   * Copies the composed prompt and toasts. The progressMs flag (D104) rides
   * along ONLY on a successful copy — the failure toast is the plain
   * degradation (no bar over a navigation that follows anyway).
   */
  private async copyPrompt(prompt: string, progressMs?: number): Promise<boolean> {
    const ok = await writeClipboard(prompt);
    this.showToast(ok ? STRINGS.jumpCopied : STRINGS.copyFailed, ok ? progressMs : undefined);
    return ok;
  }

  /**
   * Writes text to the clipboard (the app's fallback chain) and reports
   * whether it worked — no toast here. The start card shows the outcome
   * inline; the copy methods above toast themselves.
   */
  async copyText(text: string): Promise<boolean> {
    return writeClipboard(text);
  }

  showToast(message: string, progressMs?: number): void {
    this._toastCounter += 1;
    const id = this._toastCounter;
    // Replace the single toast slot with a fresh entry (new id → the UI
    // re-creates the node and replays the enter animation).
    this._toasts.set([{ message, id, progressMs }]);
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this._toastTimer = null;
      this._toasts.set([]);
    }, TOAST_MS);
  }

  dismissError(): void {
    this._state.update((s) => ({ ...s, error: null }));
  }

  /* ── shell shims ─────────────────────────────────────────────── */
  updateState(updater: (state: AppState) => AppState): void {
    this._state.update(updater);
  }
}

/**
 * Writes text to the clipboard: the async Clipboard API first, with the
 * `execCommand` fallback for non-secure contexts. Returns whether the text
 * actually made it into the clipboard.
 */
async function writeClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy') === true;
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }
}
