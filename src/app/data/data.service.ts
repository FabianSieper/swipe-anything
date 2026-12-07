/**
 * Data service — the app's single source of truth.
 *
 * Browser-only refactor: all user data lives in the browser's IndexedDB
 * (db.ts). The app starts empty (D73 — no seed): every pool is filled
 * through the paste-import contract (§6 item 4). The service owns the
 * swipe session, persists every decision as one atomic IndexedDB
 * transaction, fetches card art (Scryfall direct, with a 24 h IDB
 * cache — card-lookup.ts, R5) and exposes everything as signals for the
 * UI. UI components delegate all data work here.
 *
 * Data model: every swipe category (see `categories.ts`) resolves to a data
 * family — MTG keyed by Archidekt link, Geschenke keyed by person slug. The
 * adapter + string table switch with the family; the category is what the UI
 * selects (start screen, in-app menu). Family-specific persistence
 * semantics live in the adapters (buildWrites); this service stays
 * family-agnostic about the data itself.
 *
 * Concurrency: every `load()` bumps a generation counter; a load whose
 * generation is stale (a mode/feature/key switch happened while it was in
 * flight) bails before touching state — so a slow load can never overwrite a
 * newer mode's data (or persist the wrong feature's lists).
 */

import { Injectable, OnDestroy, signal, computed, inject } from '@angular/core';
import {
  SwipeItem,
  SwipeSession,
  SwipeDecision,
  ModeState,
  buildPool,
  createSession,
  MODES,
  itemName,
  itemIdentity,
  normalizeName,
} from '../core';
import type { CardData } from '../core/model/item';
import type { AppView, DeckMeta, ModeAdapter, PersonMeta } from './adapter';
import { mtgAdapter } from './mtg-adapter';
import { geschenkeAdapter } from './geschenke-adapter';
import { getSection, readSections, writeSections, sectionId, SECTION, type SectionWrite } from './db';
import { lookupCard } from './card-lookup';
import {
  parsePastePayload,
  mergeImportedItems,
  type PasteImportPlan,
  type PasteImportErrorCode,
} from './paste-import';
import { buildBrief, serializeBrief } from './brief';
import { createSerialQueue } from './import-queue';
import {
  getStoredMode,
  setStoredMode,
  clearStoredMode,
  getStoredMtgDeck,
  setStoredMtgDeck,
  clearStoredMtgDeck,
  getStoredGeschenkePerson,
  setStoredGeschenkePerson,
  clearStoredGeschenkePerson,
} from './storage';
import {
  deleteKeys,
  deleteFamilies,
  resetProgress,
  countKeyDeletion,
  countProgressReset,
  type DeleteOp,
  type DeleteOutcome,
  type FamilyScopes,
} from './delete';
import { Mode, ModeStrings, STRINGS } from '../i18n/strings';
import { CATEGORIES, CategoryId, categoryById, migrateStoredCategory, type SwipeCategory } from './categories';
import { allPoolsEmpty } from './first-visit';
import { UiService } from '../ui/ui.service';

export type { Mode, CategoryId, SwipeCategory, DeleteOp };

/**
 * The flowing app state (REQUIREMENTS.md §3–4). `session` and `cache` live
 * outside the signal (a closure-based state machine and a mutable cache);
 * every mutation bumps `_revision` so the derived computeds recompute.
 */
export interface AppState {
  feature: 'cards' | 'commanders';
  archLink: string | null;
  personKey: string | null;
  decks: string[];
  people: string[];
  meta: Record<string, PersonMeta>;
  deckMeta: Record<string, DeckMeta>;
  currentMap: Record<string, SwipeItem[]>;
  suggestedMap: Record<string, SwipeItem[]>;
  likedMap: Record<string, SwipeItem[]>;
  currentCards: SwipeItem[];
  deckCards: SwipeItem[];
  givenCards: SwipeItem[];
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
 * The result of a paste import (contract 3). Failures carry a stable,
 * locale-neutral error code — the paste UI maps codes to localized strings.
 */
export type PasteImportOutcome =
  | {
      ok: true;
      /** Items actually appended to current[key] (after all dedup). */
      imported: number;
      /** Items dropped: unusable, payload-internal dupes, existing-key dupes, overflow. */
      skipped: number;
      key: string;
      family: string;
      feature: string;
      /** True when the view switched to the imported key/category. */
      contextSwitched: boolean;
    }
  | { ok: false; error: PasteImportErrorCode };

/**
 * The result of a delete operation. Failures carry a stable,
 * locale-neutral error code — the data dialog maps codes to localized
 * strings (the paste import's pattern):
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
const TOAST_MS = 2400;

/**
 * A toast entry — the list is replaced (not appended), so `@for … track id`
 * re-creates the DOM node and the enter animation replays on every message.
 */
export interface Toast {
  message: string;
  id: number;
}

@Injectable({ providedIn: 'root' })
export class DataService implements OnDestroy {
  private readonly ui = inject(UiService);

  /* ── reactive state ─────────────────────────────────────────── */
  private readonly _state = signal<AppState>(this.getInitialState());
  readonly state = this._state.asReadonly();

  private readonly _category = signal<CategoryId>(this.readStoredCategory() ?? 'mtg-cards');
  readonly category = this._category.asReadonly();

  private readonly _revision = signal(0);

  /**
   * First-visit detection (REQUIREMENTS.md §2): null while checking, true
   * when no category pool carries a single item (the how-to card shows),
   * false otherwise. Set once at boot and refreshed after every successful
   * paste import — a reactive derivation from the real pools (design §4.3).
   */
  private readonly _firstVisit = signal<boolean | null>(null);
  readonly firstVisit = this._firstVisit.asReadonly();

  private readonly _toasts = signal<Toast[]>([]);
  readonly toasts = this._toasts.asReadonly();

  /* ── non-signal internals ───────────────────────────────────── */
  private _session: SwipeSession | null = null;
  private readonly _cache = new Map<string, CardData>();
  private readonly _cardInflight = new Map<string, Promise<CardData | null>>();
  private readonly _cacheRev = signal(0);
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
   * Imports queued or running (W1). decide()/undo() stand down while this
   * is non-zero: their fire-and-forget persists would otherwise race the
   * import's read-modify-write cycle and could commit stale lists over the
   * import commit (the K2.3 clobber, residual window).
   */
  private _pendingImports = 0;

  private readonly adapters: Record<Mode, ModeAdapter> = {
    mtg: mtgAdapter,
    geschenke: geschenkeAdapter,
  };

  constructor() {
    // Best-effort persistent storage (REQUIREMENTS §6 item 2): asks the browser
    // not to evict the database under storage pressure. Silent — a denied
    // or missing API only means the documented eviction risk stays.
    globalThis.navigator?.storage?.persist?.()?.catch(() => {});
  }

  /* ── derived state ──────────────────────────────────────────── */
  /** The full registry — start screen + in-app menu render this. */
  readonly categories = computed<readonly SwipeCategory[]>(() => CATEGORIES);
  /** The active category. */
  readonly activeCategory = computed<SwipeCategory>(() => categoryById(this._category())!);
  /** The data family (adapter + string table) the active category uses. */
  readonly family = computed<Mode>(() => this.activeCategory().family);
  readonly strings = computed<ModeStrings>(() => STRINGS[this.family()]);
  readonly adapter = computed<ModeAdapter>(() => this.adapters[this.family()]);
  readonly feature = computed<'cards' | 'commanders'>(() => this._state().feature);
  readonly currentKey = computed<string | null>(() =>
    this.family() === 'mtg' ? this._state().archLink : this._state().personKey
  );

  readonly currentCard = computed<SwipeItem | null>(() => {
    this._revision();
    return this._session ? this._session.current() : null;
  });

  readonly currentCardName = computed<string>(() => {
    const card = this.currentCard();
    return card ? itemName(card) : '';
  });

  /**
   * The card `offset` positions ahead of the current one (offset 0 = current).
   * Used for art preloading.
   */
  currentCardAt(offset: number): SwipeItem | null {
    return this._session ? this._session.peek(offset) : null;
  }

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
   * Bumped whenever the card cache gains an entry. The cache map itself is
   * not reactive — readers like the zoom overlay depend on this so a slow
   * art fetch landing while the overlay is open still re-renders it.
   */
  readonly cacheRevision = this._cacheRev.asReadonly();

  readonly emptySummary = computed<string | null>(() => {
    const fn = this.strings().emptySummary;
    if (!fn) return null;
    const liked = this.likedCount();
    const rejected = Math.max(0, this.suggestedCount() - liked);
    return fn(liked, rejected);
  });

  readonly pickerItems = computed<PickerItem[]>(() => {
    const adapter = this.adapter();
    const app = this.appView();
    return adapter.pickerCandidates(app).map((key) => ({
      key,
      label: adapter.pickerLabel(app, key),
      meta: adapter.pickerMeta(app, key),
      initials: adapter.pickerInitials(app, key),
      active: adapter.isKeyActive(app, key),
    }));
  });

  readonly pickerChip = computed<PickerItem | null>(() => {
    const key = this.currentKey();
    if (!key) return null;
    const adapter = this.adapter();
    const app = this.appView();
    return {
      key,
      label: adapter.pickerLabel(app, key),
      meta: adapter.pickerMeta(app, key),
      initials: adapter.pickerInitials(app, key),
      active: true,
    };
  });

  /**
   * The picker renders only while there is something to switch
   * (REQUIREMENTS §3.10): a single filled pool — the common agent case, one
   * deck or one person — shows no picker button at all.
   */
  readonly pickerVisible = computed<boolean>(() => this.pickerItems().length > 1);

  /* ── lifecycle ──────────────────────────────────────────────── */
  ngOnDestroy(): void {
    this.clearSwipeTimer();
    if (this._toastTimer) clearTimeout(this._toastTimer);
  }

  private getInitialState(): AppState {
    return {
      feature: 'cards',
      archLink: null,
      personKey: null,
      decks: [],
      people: [],
      meta: {},
      deckMeta: {},
      currentMap: {},
      suggestedMap: {},
      likedMap: {},
      currentCards: [],
      deckCards: [],
      givenCards: [],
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

  private readStoredCategory(): CategoryId | null {
    const stored = getStoredMode();
    return stored ? migrateStoredCategory(stored) : null;
  }

  /**
   * Builds the plain object view the adapters read from. Reads only —
   * key mutation goes through setCategory/switchKey.
   */
  private appView(): AppView {
    const s = this._state();
    return {
      feature: s.feature,
      archLink: s.archLink,
      personKey: s.personKey,
      decks: s.decks,
      people: s.people,
      meta: s.meta,
      deckMeta: s.deckMeta,
      currentMap: s.currentMap,
      suggestedMap: s.suggestedMap,
      likedMap: s.likedMap,
      currentCards: s.currentCards,
      deckCards: s.deckCards,
      givenCards: s.givenCards,
      suggested: s.suggested,
      liked: s.liked,
    };
  }

  /* ── loading ────────────────────────────────────────────────── */

  /**
   * One-shot boot check: reads every registered category's current section
   * and flags the how-to state when all pools are empty. The app starts
   * with an empty database (D73 — no seed import), so a fresh browser
   * lands on the how-to card by design. Fail open: if the check itself
   * cannot run (a read fails mid-boot), the flag settles to false — the
   * normal start screen renders, and a tile click surfaces the real load
   * error. The screen must never stay in the silent logo-only state.
   */
  async checkFirstVisit(): Promise<void> {
    if (this._firstVisit() !== null) return; // already checked this page load
    await this.computeFirstVisit();
  }

  /**
   * Reads every registered category's current section and sets the flag.
   * Called once at boot (checkFirstVisit) and after every successful
   * paste-import commit (design §4.3 — the flag is a REACTIVE derivation
   * from the real pools, not a stale one-shot: the start card must not
   * survive a fill, and a no-op import must not dismiss it either).
   * Swipe persists deliberately do NOT refresh: the start screen is only
   * ever visible pre-category, and the boot check recomputes on the next
   * load anyway.
   *
   * Fail open: a failed read settles the flag to false — the normal start
   * screen renders and a tile click surfaces the real load error; the
   * screen must never stay in the silent logo-only state, nor strand on
   * the how-to card.
   */
  private async computeFirstVisit(): Promise<void> {
    try {
      // One current-section per registered category — derived from the
      // registry, so a new category is picked up automatically (REQUIREMENTS
      // §2.5, categories.ts extension point). geschenke has no feature knob,
      // so its feature key is ''.
      const pools = await Promise.all(
        CATEGORIES.map((cat) => getSection<SwipeItem[]>(cat.family, cat.feature ?? '', SECTION.current))
      );
      this._firstVisit.set(allPoolsEmpty(pools));
    } catch {
      this._firstVisit.set(false); // fail open — see doc
    }
  }

  /**
   * Loads the data for the active mode. Called on init and after any
   * key/feature/mode switch. Errors surface through the `error` signal.
   *
   * Concurrent calls are serialized by generation: only the newest load may
   * write state (an in-flight older load bails as soon as it notices).
   */
  async load(): Promise<void> {
    const gen = ++this._loadGen;
    const family = this.family();
    this._state.update((s) => ({ ...s, loading: true, error: null }));
    try {
      if (family === 'mtg') {
        await this.loadMtg(gen);
      } else {
        await this.loadGeschenke(gen);
      }
    } catch (err: any) {
      if (gen !== this._loadGen) return; // superseded — a newer load owns the state
      const strings = STRINGS[this.family()];
      this._state.update((s) => ({
        ...s,
        error: { title: strings.overlayTitle, message: String((err && err.message) || err) },
      }));
    } finally {
      if (gen === this._loadGen) {
        this._state.update((s) => ({ ...s, loading: false }));
      }
    }
  }

  private async loadMtg(gen: number): Promise<void> {
    const adapter = mtgAdapter;
    const feature = this._state().feature;
    // Five section reads: the feature's three pools + the SHARED deck/meta
    // lists (feature '') — the old server model kept those in the base
    // suggestions.json, shared by both MTG features.
    const [current, suggested, liked, deckResult, metaResult] = await Promise.all([
      getSection<SwipeItem[]>(adapter.id, feature, SECTION.current),
      getSection<SwipeItem[]>(adapter.id, feature, SECTION.suggested),
      getSection<SwipeItem[]>(adapter.id, feature, SECTION.liked),
      getSection<SwipeItem[]>(adapter.id, '', SECTION.deck),
      getSection<DeckMeta>(adapter.id, '', SECTION.meta),
    ]);
    if (gen !== this._loadGen) return; // superseded mid-flight

    const deckSection = deckResult ?? {};
    const deckMeta = metaResult ?? {};
    const decks = Object.keys(deckSection).sort();
    if (!decks.length) {
      throw new Error(
        'No deck loaded yet — ask your AI agent for a JSON payload and paste it into the app.'
      );
    }

    const currentMap = current ?? {};
    const suggestedMap = suggested ?? {};
    const likedMap = liked ?? {};

    let archLink = this._state().archLink;
    if (!archLink || decks.indexOf(archLink) === -1) {
      const stored = getStoredMtgDeck();
      // The stale key is excluded from the candidate view (archLink: null), so
      // the fallback can never re-select a key without data.
      const view: AppView = { ...this.appView(), decks, currentMap, suggestedMap, deckMeta, archLink: null };
      const candidates = adapter.pickerCandidates(view);
      const fallback = candidates[0] || decks[0];
      // Only continue a stored key while it still carries swipable data: an
      // emptied deck (or the sibling MTG feature's key, which shares the
      // storage slot) must not win over a data-carrying deck — that would
      // strand the user on an empty "All done" (review finding).
      archLink = stored && candidates.indexOf(stored) !== -1 ? stored : fallback;
    }

    const currentCards = Array.isArray(currentMap[archLink]) ? currentMap[archLink].slice() : [];
    const suggestedList = Array.isArray(suggestedMap[archLink]) ? suggestedMap[archLink].slice() : [];
    const likedList = Array.isArray(likedMap[archLink]) ? likedMap[archLink].slice() : [];
    const deckCards = Array.isArray(deckSection[archLink]) ? deckSection[archLink].slice() : [];

    this._state.update((s) => ({
      ...s,
      deckMeta,
      decks,
      currentMap,
      suggestedMap,
      likedMap,
      archLink,
      currentCards,
      suggested: suggestedList,
      liked: likedList,
      deckCards,
      givenCards: [],
      undoStack: [],
    }));
    this.buildSession();
  }

  private async loadGeschenke(gen: number): Promise<void> {
    // Five section reads — geschenke has no feature knob (feature '').
    const [current, suggested, liked, given, meta] = await Promise.all([
      getSection<SwipeItem[]>(geschenkeAdapter.id, '', SECTION.current),
      getSection<SwipeItem[]>(geschenkeAdapter.id, '', SECTION.suggested),
      getSection<SwipeItem[]>(geschenkeAdapter.id, '', SECTION.liked),
      getSection<SwipeItem[]>(geschenkeAdapter.id, '', SECTION.given),
      getSection<PersonMeta>(geschenkeAdapter.id, '', SECTION.meta),
    ]);
    if (gen !== this._loadGen) return; // superseded mid-flight

    const metaMap = meta ?? {};
    const givenMap = given ?? {};
    const people = Object.keys(metaMap).sort((a, b) => {
      const an = (metaMap[a] && metaMap[a].name) || a;
      const bn = (metaMap[b] && metaMap[b].name) || b;
      return an.localeCompare(bn, 'de');
    });
    if (!people.length) {
      throw new Error(
        'Keine Person geladen — bitte deinen KI-Agenten um ein JSON-Payload und füge es in der App ein.'
      );
    }

    const currentMap = current ?? {};
    const suggestedMap = suggested ?? {};
    const likedMap = liked ?? {};

    let personKey = this._state().personKey;
    if (!personKey || people.indexOf(personKey) === -1) {
      const stored = getStoredGeschenkePerson();
      // The stale key is excluded from the candidate view (personKey: null).
      const view: AppView = { ...this.appView(), people, currentMap, suggestedMap, meta: metaMap, personKey: null };
      const candidates = geschenkeAdapter.pickerCandidates(view);
      const fallback = candidates[0] || people[0];
      // Same rule as MTG: a stored meta-only person (no current/suggested
      // data) yields to a person that actually has something to swipe.
      personKey = stored && candidates.indexOf(stored) !== -1 ? stored : fallback;
    }

    const currentCards = Array.isArray(currentMap[personKey]) ? currentMap[personKey].slice() : [];
    const givenCards = Array.isArray(givenMap[personKey]) ? givenMap[personKey].slice() : [];
    const notLiked = Array.isArray(suggestedMap[personKey]) ? suggestedMap[personKey] : [];
    const likedList = Array.isArray(likedMap[personKey]) ? likedMap[personKey].slice() : [];

    // suggested holds only not-liked gifts; liked only liked ones.
    // The frontend keeps a merged view (deduped case-insensitively by
    // identity — D74/W3: id with name fallback).
    const mergedSeen = new Set<string>();
    const suggestedMerged: SwipeItem[] = [];
    notLiked.concat(likedList).forEach((gift) => {
      const key = itemIdentity(gift);
      if (!key || mergedSeen.has(key)) return;
      mergedSeen.add(key);
      suggestedMerged.push(gift);
    });

    this._state.update((s) => ({
      ...s,
      meta: metaMap,
      people,
      currentMap,
      suggestedMap,
      likedMap,
      personKey,
      currentCards,
      givenCards,
      suggested: suggestedMerged,
      liked: likedList,
      deckCards: [],
      undoStack: [],
    }));
    this.buildSession();
  }

  /**
   * (Re)builds the swipe session from the current cards minus the exclusion
   * sets. Resets the undo stack. Called after every load.
   */
  private buildSession(): void {
    const s = this._state();
    const family = this.family();
    this._state.update((st) => ({ ...st, undoStack: [] }));

    if (family === 'mtg') {
      const pool = buildPool(
        s.currentCards.map((n) => ({ name: itemName(n) })),
        { deck: s.deckCards, suggested: s.suggested }
      );
      this._session = createSession(pool);
    } else {
      // D74/W3: identity-based exclusion — same-name gifts with distinct
      // ids stay distinct in the pool.
      const pool = buildPool(s.currentCards, { given: s.givenCards, suggested: s.suggested }, itemIdentity);
      this._session = createSession(pool);
    }
    this._revision.update((v) => v + 1);
  }

  /* ── persistence ────────────────────────────────────────────── */
  /**
   * Persists the active key's current/suggested/liked lists as ONE
   * IndexedDB transaction — the three sections commit together or not at
   * all. This replaces the old server-side persist ordering machinery
   * (suggested → liked → current with a serialization chain), which existed
   * only because file writes were not atomic. IDB transactions on one store
   * run in creation order, so a fast swipe→undo still commits in the right
   * order without any chain. Failures surface as a toast (never block the
   * UI); a full disk gets a dedicated hint.
   *
   * Returns the persist promise and tracks it in `_persistInFlight`: the
   * paste import awaits the latest in-flight persist before reading IDB,
   * closing the swipe-import clobber window (K2.3).
   */
  private persist(): Promise<void> {
    const writes = this.adapter().buildWrites(this.appView());
    // No active key → no writes (NEVER a write with empty data — that
    // would wipe the section for every key).
    if (!writes.length) return Promise.resolve();
    const strings = STRINGS[this.family()];
    const pending = writeSections(writes).catch((err: any) => {
      const quota = err && err.name === 'QuotaExceededError';
      this.showToast(
        quota ? strings.saveFailedQuota : strings.saveFailed(String((err && err.message) || err))
      );
    });
    this._persistInFlight = pending;
    return pending;
  }

  /* ── swipe ──────────────────────────────────────────────────── */
  /**
   * Decides the current card (like / nope): advances the session, prunes the
   * current list, updates suggested/liked, persists, and renders the next card
   * after the fly-off animation. Returns false when the decision was not
   * consumed (busy / empty pool) so callers can undo side effects.
   */
  decide(decision: SwipeDecision): boolean {
    const s = this._state();
    // W1: stand down while a paste import is queued/running — this
    // decision's persist would otherwise race the import's commit.
    if (s.animating || this._pendingImports > 0) return false;
    const session = this._session;
    if (!session) return false;
    const card = session.current();
    if (!card) return false;
    // D74/W3: the swiped item's identity — same-name gifts with distinct
    // ids must remove the EXACT swiped copy from currentCards.
    const cardIdentity = itemIdentity(card);

    const family = this.family();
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
    const originalIndex =
      family === 'mtg'
        ? state.currentCards.indexOf(resultName)
        : state.currentCards.findIndex((g) => itemIdentity(g) === cardIdentity);

    const modeState: ModeState = {
      version: 1,
      suggested: state.suggested,
      liked: state.liked,
    };
    const next = MODES[family].applySwipe(modeState, family === 'mtg' ? resultName : card, decision);

    this._state.update((st) => ({
      ...st,
      undoStack: [...st.undoStack, { name: resultName, index: originalIndex }],
      // Remove exactly the swiped copy (by index), not every same-named
      // entry: hand-edited duplicates must not lose copies on a swipe —
      // undo re-inserts a single card (review finding).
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
      // Re-zoom the next card — but never toggle shut a zoom the user
      // opened by hand during the fly-off (review finding).
      if (wasZoomed && !this._state().zoomed && this._session && !this._session.isEmpty()) {
        this.toggleZoom();
      }
    }, SWIPE_MS);
    return true;
  }

  /**
   * Undoes the most recent swipe: restores the card to its original position
   * in the current list and removes it from suggested/liked.
   */
  undo(): void {
    const s = this._state();
    // W1: stand down while a paste import is queued/running (same race as
    // decide — this undo's persist would otherwise race the import).
    if (s.animating || this._pendingImports > 0) return;
    const session = this._session;
    if (!session) return;

    const card = session.undo();
    if (!card) {
      this.showToast(STRINGS[this.family()].undoNothing);
      return;
    }

    const family = this.family();
    const cardName = itemName(card);
    const normalized = normalizeName(cardName);
    // D74/W3: the undo stack's name guard stays name-based (entries carry
    // the swiped NAME), but the suggested/liked cleanup runs on identity —
    // so undoing one same-name gift never removes the other's bookkeeping.
    const cardIdentity = itemIdentity(card);
    const state = this._state();
    const entry = state.undoStack[state.undoStack.length - 1];
    const undoStack = state.undoStack.slice(0, -1);
    const currentCards = state.currentCards.slice();
    const insertIndex =
      entry && normalizeName(entry.name) === normalized
        ? Math.min(entry.index, currentCards.length)
        : currentCards.length;
    currentCards.splice(insertIndex, 0, family === 'mtg' ? cardName : card);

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
    this.showToast(STRINGS[family].undoToast(cardName));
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

  /* ── category / key switching ───────────────────────────────── */
  /**
   * Switches the active swipe category. Categories are peers (see
   * `categories.ts`); the switch resets transient state and reloads the
   * category's data. Unknown ids are ignored.
   */
  async setCategory(id: CategoryId): Promise<void> {
    const category = categoryById(id);
    if (!category || id === this._category()) return;

    setStoredMode(id);
    this._category.set(id);
    this.closeOverlays();
    this.resetTransient();
    this._state.update(() => ({ ...this.getInitialState(), feature: category.feature ?? 'cards' }));
    await this.load();
  }

  async switchKey(key: string): Promise<void> {
    if (key === this.currentKey()) return;
    this.closeOverlays();
    this.resetTransient();
    if (this.family() === 'mtg') {
      setStoredMtgDeck(key);
      this._state.update((s) => ({ ...s, archLink: key, animating: false, zoomed: false, wasZoomed: false }));
    } else {
      setStoredGeschenkePerson(key);
      this._state.update((s) => ({ ...s, personKey: key, animating: false, zoomed: false, wasZoomed: false }));
    }
    await this.load();
  }

  /** Closes panels / preview / picker when the category switches. */
  private closeOverlays(): void {
    this.ui.closePanels();
    this.ui.hidePreview();
    this.ui.setPickerMenuOpen(false);
  }

  /** Clears timers, cache and session before a reload (mode/key/feature switch). */
  private resetTransient(): void {
    this.clearSwipeTimer();
    this._cache.clear();
    this._cardInflight.clear();
    this._session = null;
    this._revision.update((v) => v + 1);
  }

  /* ── paste import (contract 3, R2a) ─────────────────────────── */
  /**
   * Imports a pasted agent payload (design §2.5). The sequence:
   *
   * 1. parse + validate (pure — a malformed paste never touches the queue),
   * 2. gate: refuse while a fly-off or a load is in flight (K2.5),
   * 3. serialize through the import queue; each task awaits the latest
   *    swipe persist, takes an atomic IDB snapshot, merges append-only
   *    (D46/D74), commits ONE transaction and mirrors the merge into the
   *    in-memory state IN THE SAME TASK — before the queue lock frees — so
   *    no later persist can clobber the import with stale state (K2.3),
   * 4. switch the view to the imported key/category so the items become
   *    visible without a reload (D61),
   * 5. the live signals re-render stage/picker (no reload anywhere).
   *
   * The session-local undo stack resets on a key/category switch (the
   * switch reloads) — accepted: importing is an explicit user action (K2.4).
   */
  async importPaste(text: string): Promise<PasteImportOutcome> {
    // K1: the registry lookup must be hasOwn-safe — a prototype-chain
    // family ('__proto__', 'constructor', ...) is NOT a registered family
    // and must fail as invalid-payload, never resolve to Object.prototype.
    const parsed = parsePastePayload(text, (family) =>
      Object.hasOwn(this.adapters, family) ? this.adapters[family as Mode] : null,
    );
    if (!parsed.ok) return parsed;

    // Gate (K2.5): a decision mid-fly-off or a load mid-flight would race
    // the commit — ask the user to wait it out instead. Re-checked at task
    // start too (the state can change while the task waits in the queue).
    const s = this._state();
    if (s.animating || s.loading) return { ok: false, error: 'busy' };

    // W2: capture the category at ENQUEUE time and hand it to the task —
    // revealImportedKey must not override a category switch the user makes
    // while the task waits in the queue or runs (the task re-checks it
    // after the commit and stands down on a mismatch).
    const categoryAtEnqueue = this._category();

    // W1: decide/undo stand down while an import is queued or running.
    this._pendingImports += 1;
    try {
      return await this._importQueue(() => this.runPasteImport(parsed.plan, categoryAtEnqueue));
    } finally {
      this._pendingImports -= 1;
    }
  }

  /**
   * One queued import task: read snapshot → merge → commit → state mirror
   * → reveal. Runs only inside `_importQueue`, one import at a time.
   *
   * @param categoryAtStart - the category captured at enqueue time (W2);
   * the post-commit guard stands the mirror/reveal down if the user has
   * switched category since.
   */
  private async runPasteImport(
    plan: PasteImportPlan,
    categoryAtStart: string,
  ): Promise<PasteImportOutcome> {
    // plan.family passed validation (parsePastePayload resolved the adapter),
    // so the lookup is safe.
    const adapter = this.adapters[plan.family as Mode]!;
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

      // Atomic snapshot: the current section + every registration container
      // the adapter manages for this key + the group context (feature-less
      // layer, D75). The registration TEMPLATE is fetched regardless of
      // plan.items: even an empty import must be able to recognize a known
      // key (a meta-only person lives in `meta`, not in `current`), while
      // the WRITE path below stays gated on plan.registration (M1: an empty
      // import never CREATES a key).
      const registrationTemplate = adapter.importRegistration(plan.key, plan.feature);
      const currentId = sectionId(plan.family, plan.feature, SECTION.current);
      const contextId = sectionId(plan.family, '', SECTION.context);
      const readIds = [currentId, contextId];
      for (const reg of registrationTemplate) {
        const id = sectionId(reg.family, reg.feature, reg.section);
        if (readIds.indexOf(id) === -1) readIds.push(id);
      }
      const snapshot = await readSections(readIds);

      const currentRecord = snapshot.get(currentId) ?? {};
      const existingList = Object.hasOwn(currentRecord, plan.key)
        ? (currentRecord[plan.key] as SwipeItem[])
        : [];
      const existing = Array.isArray(existingList) ? existingList : [];

      // Append-only merge; dedup against current[key] ONLY (D46).
      const { merged, skipped } = mergeImportedItems(existing, plan.items, (item) =>
        adapter.importDedupKey(item),
      );
      const imported = merged.length - existing.length;

      // Build the commit: current list (when items were added) + key
      // registration (only containers missing the key — a section write
      // replaces the whole record, so existing records merge in) + group
      // context (only when the paste SETS one — D75 preserve-if-absent).
      const writes: SectionWrite<unknown>[] = [];
      if (imported > 0) {
        writes.push({
          family: plan.family,
          feature: plan.feature,
          section: SECTION.current,
          data: { ...currentRecord, [plan.key]: merged },
        });
      }
      for (const reg of plan.registration) {
        const existingRecord = snapshot.get(sectionId(reg.family, reg.feature, reg.section));
        for (const [regKey, regValue] of Object.entries(reg.data)) {
          if (existingRecord && Object.hasOwn(existingRecord, regKey)) continue;
          writes.push({
            family: reg.family,
            feature: reg.feature,
            section: reg.section,
            data: { ...(existingRecord ?? {}), [regKey]: regValue },
          });
        }
      }
      // M1: context only for a KNOWN key — an empty import on a new key
      // must not leave a ghost context entry (no key exists to describe).
      // Known = items landed, the key sits in the current record, or one of
      // the adapter's registration containers already carries it (a
      // meta-only person lives in `meta`/`deck`, not in `current`). The
      // TEMPLATE (not plan.registration, which is empty for items:[]) drives
      // this clause, so a meta-only person's context can still be updated.
      const keyKnown =
        imported > 0 ||
        Object.hasOwn(currentRecord, plan.key) ||
        registrationTemplate.some((reg) => {
          const rec = snapshot.get(sectionId(reg.family, reg.feature, reg.section));
          return rec !== undefined && Object.hasOwn(rec, plan.key);
        });
      if (plan.groupContext !== null && keyKnown) {
        const contextRecord = snapshot.get(contextId) ?? {};
        writes.push({
          family: plan.family,
          feature: '',
          section: SECTION.context,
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
          key: plan.key,
          family: plan.family,
          feature: plan.feature,
          contextSwitched: false,
        };
      }

      // IDB commit — ONE transaction (current + registration + context).
      await writeSections(writes);

      // Design §4.3: the pools just changed — recompute the first-visit
      // flag NOW (before the reveal), so the start card's transition keys
      // off the real state even when the category switch below stands down.
      await this.computeFirstVisit();

      // W2: the user switched category mid-task — the commit stands (IDB
      // is correct), but writing the merge into a DIFFERENT category's
      // state would leak cross-feature keys through currentMap, and
      // revealing would fight their navigation. They land on the import
      // whenever they switch back (the next load reads the commit).
      if (this._category() !== categoryAtStart) {
        return {
          ok: true,
          imported,
          skipped: plan.skipped + skipped,
          key: plan.key,
          family: plan.family,
          feature: plan.feature,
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
        key: plan.key,
        family: plan.family,
        feature: plan.feature,
        contextSwitched,
      };
    } catch {
      return { ok: false, error: 'storage-failed' };
    }
  }

  /**
   * Switches the view onto the imported key so its items become visible
   * (design §2.5.7 — the Regelfall of a first paste from the start card).
   * A cross-family/cross-feature import switches the CATEGORY (the commit
   * already landed, so the category's load() sees the imported data); a
   * different key within the active category switches the key; the already
   * active key just rebuilds its session. The stored preference is set
   * FIRST so the reload lands on the imported key even when other keys
   * carry data.
   *
   * @param merged - the committed current[key] list (existing + imported),
   * mirrored into the active lists when the key is already active.
   */
  private async revealImportedKey(plan: PasteImportPlan, merged: SwipeItem[]): Promise<boolean> {
    const target = CATEGORIES.find(
      (cat) => cat.family === plan.family && (cat.feature ?? '') === plan.feature,
    );
    // W2: a family without a registered category (registry drift) commits
    // but is not revealed — never switch keys across families blindly.
    if (!target) return false;
    if (target.id !== this._category()) {
      if (plan.family === 'mtg') setStoredMtgDeck(plan.key);
      else setStoredGeschenkePerson(plan.key);
      await this.setCategory(target.id);
      // M2: the user switched category WHILE setCategory was loading (its
      // load was superseded, setCategory resolved anyway). Switching the key
      // now would write the stored preference under the now-FOREIGN family
      // and land on a fallback key; the plan-family preference is already
      // set above and applies the next time that category is entered.
      if (this._category() !== target.id) return false;
      // The category load picks the stored key only while it carries
      // swipable data — verify and switch explicitly if it landed elsewhere.
      if (this.currentKey() !== plan.key) await this.switchKey(plan.key);
      return true;
    }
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
    if (op !== 'all' && op !== 'category' && !key) return null;
    try {
      await this._persistInFlight;
      const family = this.family();
      const adapter = this.adapters[family];
      if (op === 'all') return countKeyDeletion(this.allFamilyScopes(), null);
      if (op === 'progress') {
        return countProgressReset(family, adapter.deleteScopes(), adapter.importDedupKey, key);
      }
      return countKeyDeletion([{ family, scopes: adapter.deleteScopes() }], op === 'key' ? key : null);
    } catch {
      return null; // preview failures never block the delete
    }
  }

  /** Deletes the active key — every section of its family (D16). */
  deleteCurrentKey(): Promise<DeleteOperationOutcome> {
    return this.runDelete('key', this.currentKey());
  }

  /** Empties the whole active family — every key of it (D16). */
  deleteCurrentCategory(): Promise<DeleteOperationOutcome> {
    return this.runDelete('category', null);
  }

  /** Moves the active key's swiped items back into its pool (D16). */
  resetCurrentProgress(): Promise<DeleteOperationOutcome> {
    return this.runDelete('progress', this.currentKey());
  }

  /** Wipes every family — the app returns to the first-visit how-to (D85). */
  wipeAll(): Promise<DeleteOperationOutcome> {
    return this.runDelete('all', null);
  }

  /**
   * The delete runner — the paste import's discipline, one-to-one
   * (K2.3/K2.5): refuse while a fly-off or a load is in flight, serialize
   * through the SAME queue (an import and a delete must never interleave),
   * count `_pendingImports` so decide/undo stand down, await the latest
   * swipe persist before reading, commit in the core's ONE transaction —
   * then recompute the first-visit flag and reload the view (the signals
   * ARE the IDB state: stale maps would keep deleted cards on screen, and
   * the next swipe persist would clobber the commit).
   *
   * @param key - the active key captured at ENQUEUE time (a key/category
   *   switch while the task waits in the queue must not retarget it);
   *   null for the family-wide ops.
   */
  private async runDelete(op: DeleteOp, key: string | null): Promise<DeleteOperationOutcome> {
    // Gate (K2.5): a decision mid-fly-off or a load mid-flight would race
    // the commit — ask the user to wait it out. Re-checked at task start.
    const s = this._state();
    if (s.animating || s.loading) return { ok: false, error: 'busy' };
    if (op !== 'all' && op !== 'category' && !key) return { ok: false, error: 'no-key' };

    // W2-style capture: the family at ENQUEUE time — the commit must
    // target the family the user meant when they clicked.
    const familyAtEnqueue = this.family();

    // W1: decide/undo stand down while a delete is queued or running.
    this._pendingImports += 1;
    try {
      return await this._importQueue(() => this.runDeleteTask(op, familyAtEnqueue, key));
    } finally {
      this._pendingImports -= 1;
    }
  }

  /** The queued delete task: persist-wait → commit → recompute → reload. */
  private async runDeleteTask(
    op: DeleteOp,
    family: Mode,
    key: string | null,
  ): Promise<DeleteOperationOutcome> {
    // Re-checked at task start (K2.5 — the state can change while the
    // task waits in the queue).
    const s = this._state();
    if (s.animating || s.loading) return { ok: false, error: 'busy' };

    // Wait for the latest swipe persist before reading (K2.3) — the same
    // guard the paste task runs.
    await this._persistInFlight;

    try {
      const adapter = this.adapters[family];
      let outcome: DeleteOutcome;

      if (op === 'all') {
        // ONE transaction across every family (delete.ts). Factory prefs
        // (D85): the remembered category/deck/person point at data that
        // no longer exists — drop them, the next boot starts clean.
        outcome = await deleteFamilies(this.allFamilyScopes());
        clearStoredMode();
        clearStoredMtgDeck();
        clearStoredGeschenkePerson();
      } else if (op === 'progress') {
        outcome = await resetProgress(family, adapter.deleteScopes(), adapter.importDedupKey, key);
      } else {
        outcome = await deleteKeys(family, adapter.deleteScopes(), op === 'key' ? key : null);
        // Stored-preference hygiene: a category wipe kills every key of
        // the family; a key delete kills the stored deck/person only when
        // it points at the deleted key. (loadMtg/loadGeschenke fall back
        // to a data-carrying key either way — this keeps the slot clean.)
        if (family === 'mtg') {
          const dead = op === 'category' || (key !== null && getStoredMtgDeck() === key);
          if (dead) clearStoredMtgDeck();
        } else {
          const dead = op === 'category' || (key !== null && getStoredGeschenkePerson() === key);
          if (dead) clearStoredGeschenkePerson();
        }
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
        // how-to vs tiles). A key/category delete that emptied the active
        // family lands the loader's "nothing to swipe" error — the start
        // screen takes over instead of stranding the user on the overlay.
        // (Any OTHER load failure lands here too — home is the safe
        // fallback for a session that could not rebuild.)
        this.ui.reopenModeSelect();
      }
      return { ok: true, outcome };
    } catch {
      return { ok: false, error: 'storage-failed' };
    }
  }

  /** Every registered family with its delete scope (wipe-all, D85). */
  private allFamilyScopes(): FamilyScopes[] {
    return Object.values(this.adapters).map((adapter) => ({
      family: adapter.id,
      scopes: adapter.deleteScopes(),
    }));
  }

  /* ── card data (mtg) ────────────────────────────────────────── */
  /**
   * Fetches card data: the Scryfall lookup (card-lookup.ts — IDB cache
   * with a 24 h TTL, 429 backoff), memoized per session in memory.
   * Concurrent calls for the same name share one request.
   */
  async fetchCardData(name: string): Promise<CardData | null> {
    const key = normalizeName(name);
    if (this._cache.has(key)) return this._cache.get(key)!;

    let pending = this._cardInflight.get(key);
    if (!pending) {
      pending = (async () => {
        const result = await lookupCard(name);
        if (result) {
          this._cache.set(key, result);
          this._cacheRev.update((v) => v + 1);
        }
        return result;
      })();
      this._cardInflight.set(key, pending);
      pending.finally(() => this._cardInflight.delete(key));
    }
    return pending;
  }

  getCachedCard(name: string): CardData | undefined {
    return this._cache.get(normalizeName(name));
  }

  /* ── copy + toast ───────────────────────────────────────────── */
  /**
   * Copies a single item in the family's copy format (mtg `1x <name>`,
   * geschenke `- <name>`) — the row-click format (REQUIREMENTS.md §3).
   */
  async copyItem(item: SwipeItem): Promise<void> {
    const strings = STRINGS[this.family()];
    const name = itemName(item);
    const ok = await writeClipboard(MODES[this.family()].formatCopyText([item]));
    this.showToast(ok ? strings.copiedOne(name) : strings.copyFailed);
  }

  async copyLikes(): Promise<void> {
    const strings = STRINGS[this.family()];
    const liked = this._state().liked;
    if (!liked.length) {
      this.showToast(strings.noLikedToast);
      return;
    }
    const text = MODES[this.family()].formatCopyText(liked);
    const ok = await writeClipboard(text);
    this.showToast(ok ? strings.copyToast(liked.length) : strings.copyFailed);
  }

  async copySuggested(): Promise<void> {
    const strings = STRINGS[this.family()];
    const suggested = this._state().suggested;
    if (!suggested.length) {
      this.showToast(strings.noSuggestedToast);
      return;
    }
    const text = MODES[this.family()].formatCopyText(suggested);
    const ok = await writeClipboard(text);
    this.showToast(ok ? strings.copyToast(suggested.length) : strings.copyFailed);
  }

  /**
   * Copies the Agenten-Brief (design §3, D59–D72) to the clipboard: a
   * self-contained contract-3 document — the full agent guide, the group
   * note and the four swipe lists plus the dedup basis of the active key.
   * An agent that receives it needs neither the app nor any server state.
   * No active key → no brief (the start card carries no brief button).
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
    const family = this.family();
    const strings = STRINGS[family];
    const s = this._state(); // click-time snapshot — see docblock

    // The group note lives in the feature-less context section (D75) — read
    // it fresh. A failed read must not block the brief: the lists come from
    // memory, and a missing note is honest (null), not a reason to refuse.
    let groupContext: string | null = null;
    try {
      const context = await getSection<string>(family, '', SECTION.context);
      const raw = context?.[key];
      if (typeof raw === 'string' && raw.trim()) groupContext = raw.trim();
    } catch {
      // fail open — the brief goes out without the note
    }

    const brief = buildBrief({
      family,
      feature: family === 'mtg' ? s.feature : null,
      key,
      groupContext,
      current: s.currentCards,
      suggested: s.suggested,
      liked: s.liked,
      basis: family === 'mtg' ? s.deckCards : s.givenCards,
    });
    const ok = await writeClipboard(serializeBrief(brief));
    this.showToast(ok ? strings.briefCopied : strings.copyFailed);
  }

  /**
   * Writes text to the clipboard (the app's fallback chain) and reports
   * whether it worked — no toast here. Callers on a browser-language
   * surface (the start card, which has no family yet) localize the
   * feedback themselves; family-scoped copy methods toast inline.
   */
  async copyText(text: string): Promise<boolean> {
    return writeClipboard(text);
  }

  showToast(message: string): void {
    this._toastCounter += 1;
    const id = this._toastCounter;
    // Replace the single toast slot with a fresh entry (new id → the UI
    // re-creates the node and replays the enter animation).
    this._toasts.set([{ message, id }]);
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
