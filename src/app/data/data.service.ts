/**
 * Data service — the app's single source of truth.
 *
 * Mirrors the reference `app.js` data layer: loads per-mode data from the
 * local server, owns the swipe session, persists every decision via POST,
 * fetches card art (server proxy → Scryfall fallback → cache), and exposes
 * everything as signals for the UI. UI components delegate all data work here.
 *
 * Data model (see todo.md §5): MTG keyed by Archidekt link, Geschenke keyed by
 * person slug. The two modes share this service; the adapter + string table
 * switch with the mode.
 */

import { Injectable, OnDestroy, signal, computed } from '@angular/core';
import {
  SwipeItem,
  SwipeSession,
  SwipeDecision,
  ModeState,
  buildPool,
  createSession,
  MODES,
  itemName,
} from '../core';
import type { CardData } from '../core/model/item';
import { ModeAdapter } from './adapter';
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

export type { Mode };

/**
 * The flowing app state (todo.md §5.3). `session` and `cache` live outside the
 * signal (a closure-based state machine and a mutable cache); every mutation
 * bumps `_revision` so the derived computeds recompute.
 */
export interface AppState {
  feature: 'cards' | 'commanders';
  archLink: string | null;
  personKey: string | null;
  decks: string[];
  people: string[];
  meta: Record<string, any>;
  deckMeta: Record<string, any>;
  currentMap: Record<string, any[]>;
  suggestedMap: Record<string, any[]>;
  currentCards: SwipeItem[];
  deckCards: SwipeItem[];
  givenCards: SwipeItem[];
  suggested: SwipeItem[];
  liked: SwipeItem[];
  undoStack: Array<{ name: string; index: number }>;
  animating: boolean;
  zoomed: boolean;
  wasZoomed: boolean;
  lastOverCard: { x: number; y: number } | null;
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
 * The swipe delay (ms) — matches the reference fly-off transition (0.34s).
 */
const SWIPE_MS = 330;

/**
 * Toast lifetime (ms) — matches the reference (2400ms).
 */
const TOAST_MS = 2400;

@Injectable({ providedIn: 'root' })
export class DataService implements OnDestroy {
  /* ── reactive state ─────────────────────────────────────────── */
  private readonly _state = signal<AppState>(this.getInitialState());
  readonly state = this._state.asReadonly();

  private readonly _mode = signal<Mode>(this.readStoredMode() ?? 'mtg');
  readonly mode = this._mode.asReadonly();

  private readonly _revision = signal(0);

  private readonly _swipeDirection = signal<SwipeDecision | null>(null);
  readonly swipeDirection = this._swipeDirection.asReadonly();

  private readonly _toast = signal<{ message: string; id: number } | null>(null);
  readonly toast = this._toast.asReadonly();

  /* ── non-signal internals ───────────────────────────────────── */
  private _session: SwipeSession | null = null;
  private readonly _cache = new Map<string, CardData>();
  private _swipeTimer: ReturnType<typeof setTimeout> | null = null;
  private _toastTimer: ReturnType<typeof setTimeout> | null = null;
  private _toastCounter = 0;

  private readonly adapters: Record<Mode, ModeAdapter> = {
    mtg: mtgAdapter,
    geschenke: geschenkeAdapter,
  };

  /* ── derived state ──────────────────────────────────────────── */
  readonly strings = computed<ModeStrings>(() => STRINGS[this._mode()]);
  readonly adapter = computed<ModeAdapter>(() => this.adapters[this._mode()]);
  readonly feature = computed<'cards' | 'commanders'>(() => this._state().feature);
  readonly currentKey = computed<string | null>(() =>
    this._mode() === 'mtg' ? this._state().archLink : this._state().personKey
  );

  readonly currentCard = computed<SwipeItem | null>(() => {
    this._revision();
    return this._session ? this._session.current() : null;
  });

  readonly currentCardName = computed<string>(() => {
    const card = this.currentCard();
    return card ? itemName(card) : '';
  });

  /** The next two cards (ghost stack behind the top card). */
  readonly ghostCards = computed<SwipeItem[]>(() => {
    this._revision();
    if (!this._session) return [];
    const out: SwipeItem[] = [];
    for (let offset = 1; offset <= 2; offset++) {
      const next = this._session.peek(offset);
      if (!next) break;
      out.push(next);
    }
    return out;
  });

  /** True once a session exists (i.e. data has loaded at least once). */
  readonly hasSession = computed<boolean>(() => {
    this._revision();
    return !!this._session;
  });

  /**
   * The card `offset` positions ahead of the current one (offset 0 = current).
   * Used for ghost cards and art preloading.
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
      lastOverCard: null,
      loading: false,
      error: null,
    };
  }

  private readStoredMode(): Mode | null {
    const stored = getStoredMode();
    return stored === 'mtg' || stored === 'geschenke' ? stored : null;
  }

  /**
   * Builds the plain object view the mode adapters read from (they are written
   * against the reference `app` shape). Only used for reads — key mutation goes
   * through setMode/setFeature/switchKey.
   */
  private appView(): any {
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
   * Loads the data for the active mode. Called on init and after any
   * key/feature/mode switch. Errors surface through the `error` signal.
   */
  async load(): Promise<void> {
    const mode = this._mode();
    this._state.update((s) => ({ ...s, loading: true, error: null }));
    try {
      if (mode === 'mtg') {
        await this.loadMtg();
      } else {
        await this.loadGeschenke();
      }
    } catch (err: any) {
      const strings = STRINGS[mode];
      this._state.update((s) => ({
        ...s,
        error: { title: strings.overlayTitle, message: String((err && err.message) || err) },
      }));
    } finally {
      this._state.update((s) => ({ ...s, loading: false }));
    }
  }

  private async loadMtg(): Promise<void> {
    const adapter = mtgAdapter;
    const ep = adapter.endpoints(this._state().feature);
    const results = await Promise.all([
      fetchJSON(ep.suggestions),
      fetchJSON(ep.suggested),
      fetchJSON(ep.liked),
      fetchJSON('/mtg/suggestions.json'), // shared deck list (always)
    ]);
    const [suggestionsFile, suggestedFile, likedFile, deckFile] = results;

    const deckSection = (deckFile && deckFile.deck) || {};
    const deckMeta = (deckFile && deckFile.meta) || {};
    const decks = Object.keys(deckSection).sort();
    if (!decks.length) {
      throw new Error('No deck loaded yet — run scripts/load-deck.mjs with an Archidekt URL');
    }

    const current = (suggestionsFile && suggestionsFile.current) || {};
    const suggested = (suggestedFile && suggestedFile.suggested) || {};
    const liked = (likedFile && likedFile.liked) || {};

    let archLink = this._state().archLink;
    if (!archLink || decks.indexOf(archLink) === -1) {
      const stored = getStoredMtgDeck();
      const view = {
        decks,
        currentMap: current,
        suggestedMap: suggested,
        archLink: this._state().archLink,
      };
      const candidates = adapter.pickerCandidates(view);
      const fallback = candidates[0] || decks[0];
      archLink = stored && decks.indexOf(stored) !== -1 ? stored : fallback;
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

  private async loadGeschenke(): Promise<void> {
    const results = await Promise.all([
      fetchJSON('/geschenke/suggestions.json'),
      fetchJSON('/geschenke/suggested.json'),
      fetchJSON('/geschenke/liked.json'),
    ]);
    const [suggestionsFile, suggestedFile, likedFile] = results;

    const meta = (suggestionsFile && suggestionsFile.meta) || {};
    const given = (suggestionsFile && suggestionsFile.given) || {};
    const people = Object.keys(meta).sort((a, b) => {
      const an = (meta[a] && meta[a].name) || a;
      const bn = (meta[b] && meta[b].name) || b;
      return an.localeCompare(bn, 'de');
    });
    if (!people.length) {
      throw new Error('Keine Person geladen — führe "node scripts/add-person.mjs --name …" aus');
    }

    const current = (suggestionsFile && suggestionsFile.current) || {};
    const suggested = (suggestedFile && suggestedFile.suggested) || {};
    const liked = (likedFile && likedFile.liked) || {};

    let personKey = this._state().personKey;
    if (!personKey || people.indexOf(personKey) === -1) {
      const stored = getStoredGeschenkePerson();
      const view = {
        people,
        currentMap: current,
        suggestedMap: suggested,
        personKey: this._state().personKey,
      };
      const candidates = geschenkeAdapter.pickerCandidates(view);
      const fallback = candidates[0] || people[0];
      personKey = stored && people.indexOf(stored) !== -1 ? stored : fallback;
    }

    const currentCards = Array.isArray(current[personKey]) ? current[personKey].slice() : [];
    const givenCards = Array.isArray(given[personKey]) ? given[personKey].slice() : [];
    const notLiked = Array.isArray(suggested[personKey]) ? suggested[personKey] : [];
    const likedList = Array.isArray(liked[personKey]) ? liked[personKey].slice() : [];

    // suggested.json holds only not-liked gifts; liked.json only liked ones.
    // The frontend keeps a merged view (deduped case-insensitively by name).
    const mergedSeen = new Set<string>();
    const suggestedMerged: SwipeItem[] = [];
    notLiked.concat(likedList).forEach((gift: any) => {
      const key = String((gift && gift.name) || '').trim().toLowerCase();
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
    const mode = this._mode();
    this._state.update((st) => ({ ...st, undoStack: [] }));

    if (mode === 'mtg') {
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
   * Saves currentCards / suggested / liked through the adapter. Failures
   * surface as toasts (never block the UI), mirroring the reference.
   */
  private persist(): void {
    const adapter = this.adapter();
    const app = this.appView();
    const strings = STRINGS[this._mode()];
    adapter
      .saveCurrentCards(app)
      .catch((err) => this.showToast(strings.saveFailed(String((err && err.message) || err))));
    adapter
      .saveSuggested(app)
      .catch((err) => this.showToast(strings.saveFailed(String((err && err.message) || err))));
    adapter
      .saveLiked(app)
      .catch((err) => this.showToast(strings.saveFailed(String((err && err.message) || err))));
  }

  /* ── swipe ──────────────────────────────────────────────────── */
  /**
   * Decides the current card (like / nope): advances the session, prunes the
   * current list, updates suggested/liked, persists, and renders the next card
   * after the fly-off animation.
   */
  decide(decision: SwipeDecision): void {
    const s = this._state();
    if (s.animating) return;
    const session = this._session;
    if (!session) return;
    const card = session.current();
    if (!card) return;

    const mode = this._mode();
    const wasZoomed = s.wasZoomed;

    this._state.update((st) => ({ ...st, animating: true, wasZoomed: false }));
    this._swipeDirection.set(decision);

    const result = session.swipe(decision);
    if (!result) {
      this._state.update((st) => ({ ...st, animating: false }));
      this._swipeDirection.set(null);
      return;
    }

    const resultName = result.card;
    const state = this._state();
    const originalIndex =
      mode === 'mtg'
        ? state.currentCards.indexOf(resultName)
        : state.currentCards.findIndex((g) => itemName(g) === resultName);

    const modeState: ModeState = {
      version: 1,
      suggested: state.suggested,
      liked: state.liked,
    };
    const next = MODES[mode].applySwipe(modeState, mode === 'mtg' ? resultName : card, decision);

    this._state.update((st) => ({
      ...st,
      undoStack: [...st.undoStack, { name: resultName, index: originalIndex }],
      currentCards: st.currentCards.filter((item) => itemName(item) !== resultName),
      suggested: next.suggested,
      liked: next.liked,
    }));
    this._revision.update((v) => v + 1);

    this.persist();

    this.clearSwipeTimer();
    this._swipeTimer = setTimeout(() => {
      this._swipeTimer = null;
      this._state.update((st) => ({ ...st, animating: false }));
      this._swipeDirection.set(null);
      this._revision.update((v) => v + 1);
      if (wasZoomed && this._session && !this._session.isEmpty()) {
        this.toggleZoom();
      }
    }, SWIPE_MS);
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
      this.showToast(STRINGS[this._mode()].undoNothing);
      return;
    }

    const mode = this._mode();
    const cardName = itemName(card);
    const state = this._state();
    const entry = state.undoStack[state.undoStack.length - 1];
    const undoStack = state.undoStack.slice(0, -1);
    const currentCards = state.currentCards.slice();
    const insertIndex =
      entry && entry.name === cardName
        ? Math.min(entry.index, currentCards.length)
        : currentCards.length;
    currentCards.splice(insertIndex, 0, mode === 'mtg' ? cardName : card);

    this._state.update((st) => ({
      ...st,
      undoStack,
      currentCards,
      suggested: st.suggested.filter((item) => itemName(item) !== cardName),
      liked: st.liked.filter((item) => itemName(item) !== cardName),
    }));
    this._revision.update((v) => v + 1);

    this.persist();
    this.showToast(STRINGS[mode].undoToast(cardName));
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

  /* ── mode / feature / key switching ────────────────────────── */
  async setMode(mode: Mode): Promise<void> {
    if (mode !== 'mtg' && mode !== 'geschenke') mode = 'mtg';
    if (mode === this._mode()) return;

    setStoredMode(mode);
    this._mode.set(mode);
    this.resetTransient();
    this._state.update(() => this.getInitialState());
    await this.load();
  }

  async setFeature(feature: 'cards' | 'commanders'): Promise<void> {
    if (feature === this._state().feature) return;
    this.resetTransient();
    this._state.update((s) => ({ ...s, feature, animating: false, zoomed: false, wasZoomed: false }));
    await this.load();
  }

  async switchKey(key: string): Promise<void> {
    if (key === this.currentKey()) return;
    this.resetTransient();
    if (this._mode() === 'mtg') {
      setStoredMtgDeck(key);
      this._state.update((s) => ({ ...s, archLink: key, animating: false, zoomed: false, wasZoomed: false }));
    } else {
      setStoredGeschenkePerson(key);
      this._state.update((s) => ({ ...s, personKey: key, animating: false, zoomed: false, wasZoomed: false }));
    }
    await this.load();
  }

  /** Clears timers, cache and session before a reload (mode/key/feature switch). */
  private resetTransient(): void {
    this.clearSwipeTimer();
    this._cache.clear();
    this._session = null;
    this._swipeDirection.set(null);
    this._revision.update((v) => v + 1);
  }

  /* ── card data (mtg) ────────────────────────────────────────── */
  /**
   * Fetches card data: server proxy first, Scryfall fallback, cached by name.
   */
  async fetchCardData(name: string): Promise<CardData | null> {
    if (this._cache.has(name)) return this._cache.get(name)!;
    let result = await this.fetchCardDataViaServer(name);
    if (!result) result = await this.fetchCardDataFromScryfall(name);
    if (result) this._cache.set(name, result);
    return result;
  }

  getCachedCard(name: string): CardData | undefined {
    return this._cache.get(name);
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
  async copyCardName(name: string): Promise<void> {
    const strings = STRINGS[this._mode()];
    const ok = await writeClipboard(name);
    this.showToast(ok ? strings.copiedOne(name) : strings.copyFailed);
  }

  async copyLikes(): Promise<void> {
    const strings = STRINGS[this._mode()];
    const liked = this._state().liked;
    if (!liked.length) {
      this.showToast(strings.noLikedToast);
      return;
    }
    const text = MODES[this._mode()].formatCopyText(liked);
    const ok = await writeClipboard(text);
    this.showToast(ok ? strings.copyToast(liked.length) : strings.copyFailed);
  }

  async copySuggested(): Promise<void> {
    const strings = STRINGS[this._mode()];
    const suggested = this._state().suggested;
    if (!suggested.length) {
      this.showToast(strings.noSuggestedToast);
      return;
    }
    const text = MODES[this._mode()].formatCopyText(suggested);
    const ok = await writeClipboard(text);
    this.showToast(ok ? strings.copyToast(suggested.length) : strings.copyFailed);
  }

  showToast(message: string): void {
    this._toastCounter += 1;
    const id = this._toastCounter;
    this._toast.set({ message, id });
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this._toastTimer = null;
      this._toast.set(null);
    }, TOAST_MS);
  }

  dismissError(): void {
    this._state.update((s) => ({ ...s, error: null }));
  }

  /* ── legacy shims (removed once the UI layer lands) ─────────── */
  getMode(): Mode {
    return this._mode();
  }

  getState(): AppState {
    return this._state();
  }

  updateState(updater: (state: AppState) => AppState): void {
    this._state.update(updater);
  }

  loadModeData(): Promise<void> {
    return this.load();
  }
}

/**
 * Writes text to the clipboard: the async Clipboard API first, with the
 * `execCommand` fallback the reference uses.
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
      document.execCommand('copy');
      document.body.removeChild(textarea);
      return true;
    } catch {
      return false;
    }
  }
}