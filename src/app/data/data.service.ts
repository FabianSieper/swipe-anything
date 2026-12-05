/**
 * Data service — the app's single source of truth.
 *
 * Loads per-category data from the local server, owns the swipe session,
 * persists every decision via POST, fetches card art (server proxy →
 * Scryfall fallback → cache), and exposes everything as signals for the UI.
 * UI components delegate all data work here.
 *
 * Data model: every swipe category (see `categories.ts`) resolves to a data
 * family — MTG keyed by Archidekt link, Geschenke keyed by person slug. The
 * adapter + string table switch with the family; the category is what the UI
 * selects (start screen, in-app menu).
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
  normalizeName,
} from '../core';
import type { CardData } from '../core/model/item';
import type { AppView, DeckMeta, ModeAdapter, PersonMeta } from './adapter';
import { mtgAdapter } from './mtg-adapter';
import { geschenkeAdapter } from './geschenke-adapter';
import { fetchJSON } from './fetch';
import {
  getStoredMode,
  setStoredMode,
  getStoredMtgDeck,
  setStoredMtgDeck,
  getStoredGeschenkePerson,
  setStoredGeschenkePerson,
} from './storage';
import { Mode, ModeStrings, STRINGS } from '../i18n/strings';
import { CATEGORIES, CategoryId, categoryById, migrateStoredCategory, type SwipeCategory } from './categories';
import { buildExportUrl, exportFileName, type ExportList, type ExportFormat } from './export';
import { allPoolsEmpty } from './first-visit';
import { UiService } from '../ui/ui.service';

export type { Mode, CategoryId, SwipeCategory };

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
   * false otherwise. Checked once per page load.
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
   * Serializes persist generations. The server applies POSTs in arrival
   * order (last write wins), so generation N+1's writes must not land
   * before generation N's — a fast swipe→undo would otherwise stale-
   * overwrite the fresh state (the decision silently reverts on reload).
   */
  private _persistChain: Promise<unknown> = Promise.resolve();

  private readonly adapters: Record<Mode, ModeAdapter> = {
    mtg: mtgAdapter,
    geschenke: geschenkeAdapter,
  };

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
      currentCards: s.currentCards,
      deckCards: s.deckCards,
      givenCards: s.givenCards,
      suggested: s.suggested,
      liked: s.liked,
    };
  }

  /* ── loading ────────────────────────────────────────────────── */

  /**
   * One-shot first-visit check: fetches every registered category's
   * suggestions file and flags the how-to state when all pools are empty.
   * Fail open: if the check itself cannot run (fetch fails mid-boot), the
   * flag settles to false — the normal start screen renders, and a tile
   * click surfaces the real load error. The screen must never stay in the
   * silent logo-only state.
   */
  async checkFirstVisit(): Promise<void> {
    if (this._firstVisit() !== null) return; // already checked this page load
    try {
      // One suggestions file per registered category — derived from the
      // registry (+ each family's adapter), so a new category is picked up
      // automatically (REQUIREMENTS §2.5, categories.ts extension point).
      const sources = await Promise.all(
        CATEGORIES.map((cat) =>
          fetchJSON(this.adapters[cat.family].endpoints(cat.feature).suggestions)
        )
      );
      this._firstVisit.set(allPoolsEmpty(sources));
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
    const ep = adapter.endpoints(this._state().feature);
    const sharedDeckList = '/mtg/suggestions.json'; // always the base file
    const results = await Promise.all([
      fetchJSON(ep.suggestions),
      fetchJSON(ep.suggested),
      fetchJSON(ep.liked),
      // When the feature endpoints ARE the shared file, reuse the first fetch.
      ep.suggestions === sharedDeckList ? null : fetchJSON(sharedDeckList),
    ]);
    if (gen !== this._loadGen) return; // superseded mid-flight
    const [suggestionsFile, suggestedFile, likedFile, deckResult] = results;
    const deckFile = deckResult ?? suggestionsFile;

    const deckSection = (deckFile && deckFile.deck) || {};
    const deckMeta: Record<string, DeckMeta> = (deckFile && deckFile.meta) || {};
    const decks = Object.keys(deckSection).sort();
    if (!decks.length) {
      throw new Error('No deck loaded yet — run scripts/load-deck.mjs with an Archidekt URL');
    }

    const current: Record<string, SwipeItem[]> = (suggestionsFile && suggestionsFile.current) || {};
    const suggested: Record<string, SwipeItem[]> = (suggestedFile && suggestedFile.suggested) || {};
    const liked: Record<string, SwipeItem[]> = (likedFile && likedFile.liked) || {};

    let archLink = this._state().archLink;
    if (!archLink || decks.indexOf(archLink) === -1) {
      const stored = getStoredMtgDeck();
      // The stale key is excluded from the candidate view (archLink: null), so
      // the fallback can never re-select a key without data.
      const view: AppView = { ...this.appView(), decks, currentMap: current, suggestedMap: suggested, deckMeta, archLink: null };
      const candidates = adapter.pickerCandidates(view);
      const fallback = candidates[0] || decks[0];
      // Only continue a stored key while it still carries swipable data: an
      // emptied deck (or the sibling MTG feature's key, which shares the
      // storage slot) must not win over a data-carrying deck — that would
      // strand the user on an empty "All done" (review finding).
      archLink = stored && candidates.indexOf(stored) !== -1 ? stored : fallback;;
    }

    const currentCards = Array.isArray(current[archLink]) ? current[archLink].slice() : [];
    const suggestedList = Array.isArray(suggested[archLink]) ? suggested[archLink].slice() : [];
    const likedList = Array.isArray(liked[archLink]) ? liked[archLink].slice() : [];
    const deckCards = Array.isArray(deckSection[archLink]) ? deckSection[archLink].slice() : [];

    this._state.update((s) => ({
      ...s,
      deckMeta,
      decks,
      currentMap: current,
      suggestedMap: suggested,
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
    const results = await Promise.all([
      fetchJSON('/geschenke/suggestions.json'),
      fetchJSON('/geschenke/suggested.json'),
      fetchJSON('/geschenke/liked.json'),
    ]);
    if (gen !== this._loadGen) return; // superseded mid-flight
    const [suggestionsFile, suggestedFile, likedFile] = results;

    const meta: Record<string, PersonMeta> = (suggestionsFile && suggestionsFile.meta) || {};
    const given: Record<string, SwipeItem[]> = (suggestionsFile && suggestionsFile.given) || {};
    const people = Object.keys(meta).sort((a, b) => {
      const an = (meta[a] && meta[a].name) || a;
      const bn = (meta[b] && meta[b].name) || b;
      return an.localeCompare(bn, 'de');
    });
    if (!people.length) {
      throw new Error('Keine Person geladen — führe "node scripts/add-person.mjs --name …" aus');
    }

    const current: Record<string, SwipeItem[]> = (suggestionsFile && suggestionsFile.current) || {};
    const suggested: Record<string, SwipeItem[]> = (suggestedFile && suggestedFile.suggested) || {};
    const liked: Record<string, SwipeItem[]> = (likedFile && likedFile.liked) || {};

    let personKey = this._state().personKey;
    if (!personKey || people.indexOf(personKey) === -1) {
      const stored = getStoredGeschenkePerson();
      // The stale key is excluded from the candidate view (personKey: null).
      const view: AppView = { ...this.appView(), people, currentMap: current, suggestedMap: suggested, meta, personKey: null };
      const candidates = geschenkeAdapter.pickerCandidates(view);
      const fallback = candidates[0] || people[0];
      // Same rule as MTG: a stored meta-only person (no current/suggested
      // data) yields to a person that actually has something to swipe.
      personKey = stored && candidates.indexOf(stored) !== -1 ? stored : fallback;
    }

    const currentCards = Array.isArray(current[personKey]) ? current[personKey].slice() : [];
    const givenCards = Array.isArray(given[personKey]) ? given[personKey].slice() : [];
    const notLiked = Array.isArray(suggested[personKey]) ? suggested[personKey] : [];
    const likedList = Array.isArray(liked[personKey]) ? liked[personKey].slice() : [];

    // suggested.json holds only not-liked gifts; liked.json only liked ones.
    // The frontend keeps a merged view (deduped case-insensitively by name).
    const mergedSeen = new Set<string>();
    const suggestedMerged: SwipeItem[] = [];
    notLiked.concat(likedList).forEach((gift) => {
      const key = normalizeName(itemName(gift));
      if (!key || mergedSeen.has(key)) return;
      mergedSeen.add(key);
      suggestedMerged.push(gift);
    });

    this._state.update((s) => ({
      ...s,
      meta,
      people,
      currentMap: current,
      suggestedMap: suggested,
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
      const pool = buildPool(s.currentCards, {
        given: s.givenCards,
        suggested: s.suggested,
      });
      this._session = createSession(pool);
    }
    this._revision.update((v) => v + 1);
  }

  /* ── persistence ────────────────────────────────────────────── */
  /**
   * Saves suggested / liked / currentCards through the adapter, serialized:
   * each generation's POSTs fully land before the next one dispatches (the
   * server applies writes in arrival order — a fast swipe→undo must not
   * stale-overwrite). Progress files save BEFORE the pruned current and a
   * failure aborts the rest: a failed save can then only put the swiped
   * card back into the pool on the next load, never lose it from every
   * file. Failures surface as a toast (never block the UI).
   */
  private persist(): void {
    const adapter = this.adapter();
    const app = this.appView();
    const strings = STRINGS[this.family()];
    const flush = async (): Promise<void> => {
      try {
        await adapter.saveSuggested(app);
        await adapter.saveLiked(app);
        await adapter.saveCurrentCards(app);
      } catch (err: any) {
        this.showToast(strings.saveFailed(String((err && err.message) || err)));
      }
    };
    // The reject handler keeps the chain alive no matter what a previous
    // generation did (flush itself cannot reject — but nothing may poison
    // the queue for the decisions that follow).
    this._persistChain = this._persistChain.then(flush, flush);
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
    if (s.animating) return false;
    const session = this._session;
    if (!session) return false;
    const card = session.current();
    if (!card) return false;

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
        : state.currentCards.findIndex((g) => itemName(g) === resultName);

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
    if (s.animating) return;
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
    const state = this._state();
    const entry = state.undoStack[state.undoStack.length - 1];
    const undoStack = state.undoStack.slice(0, -1);
    const currentCards = state.currentCards.slice();
    const insertIndex =
      entry && normalizeName(entry.name) === normalized
        ? Math.min(entry.index, currentCards.length)
        : currentCards.length;
    currentCards.splice(insertIndex, 0, family === 'mtg' ? cardName : card);

    // Compare normalized so whitespace variants in hand-edited data cannot
    // leave a ghost entry behind in suggested/liked.
    this._state.update((st) => ({
      ...st,
      undoStack,
      currentCards,
      suggested: st.suggested.filter((item) => normalizeName(itemName(item)) !== normalized),
      liked: st.liked.filter((item) => normalizeName(itemName(item)) !== normalized),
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

  /* ── card data (mtg) ────────────────────────────────────────── */
  /**
   * Fetches card data: server proxy first, Scryfall fallback, cached by
   * normalized name. Concurrent calls for the same name share one request.
   */
  async fetchCardData(name: string): Promise<CardData | null> {
    const key = normalizeName(name);
    if (this._cache.has(key)) return this._cache.get(key)!;

    let pending = this._cardInflight.get(key);
    if (!pending) {
      pending = (async () => {
        let result = await this.fetchCardDataViaServer(name);
        if (!result) result = await this.fetchCardDataFromScryfall(name);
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

  private async fetchCardDataViaServer(name: string): Promise<CardData | null> {
    try {
      const res = await fetch('/mtg/card?name=' + encodeURIComponent(name), { cache: 'no-store' });
      if (!res.ok) return null;
      const result = await res.json();
      if (!result || !result.name) return null;
      return result;
    } catch {
      return null;
    }
  }

  private async fetchCardDataFromScryfall(name: string): Promise<CardData | null> {
    try {
      const res = await fetch('https://api.scryfall.com/cards/named?exact=' + encodeURIComponent(name));
      if (!res.ok) return null;
      const card = await res.json();
      if (!card || !card.name) return null;
      return {
        name: card.name,
        manaCost: card.mana_cost || '',
        typeLine: card.type_line || '',
        oracleText: card.oracle_text || '',
        edhrecRank: typeof card.edhrec_rank === 'number' ? card.edhrec_rank : null,
        image:
          (card.image_uris && (card.image_uris.normal || card.image_uris.large || card.image_uris.art_crop)) ||
          null,
        priceEur: (card.prices && card.prices.eur) || null,
        priceUsd: (card.prices && card.prices.usd) || null,
      };
    } catch {
      return null;
    }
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

  /* ── list export ─────────────────────────────────────────────── */

  /**
   * Downloads one export list (REQUIREMENTS.md §6). The server endpoint
   * owns the list computation (unswiped/swiped/liked/disliked), so the UI
   * and local agents get identical data; this only triggers the download.
   */
  async exportList(list: ExportList, format: ExportFormat): Promise<void> {
    const strings = STRINGS[this.family()];
    const key = this.currentKey();
    if (!key) {
      this.showToast(strings.exportFailed);
      return;
    }
    try {
      const res = await fetch(buildExportUrl(this._category(), key, list, format));
      if (!res.ok) throw new Error(`export failed: ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = exportFileName(this._category(), key, list, format);
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      this.showToast(strings.exportFailed);
    }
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