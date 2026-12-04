/**
 * Data service — manages data loading, persistence, and state.
 */

import { Injectable, signal, computed } from '@angular/core';
import { ModeAdapter } from '../data/adapter';
import { mtgAdapter } from '../data/mtg-adapter';
import { geschenkeAdapter } from '../data/geschenke-adapter';
import { getStoredMode, setStoredMode } from '../data/storage';

export type Mode = 'mtg' | 'geschenke';

export interface AppState {
  mode: Mode;
  feature: 'cards' | 'commanders';
  archLink: string | null;
  personKey: string | null;
  decks: string[];
  people: string[];
  meta: Record<string, any>;
  deckMeta: Record<string, any>;
  currentMap: Record<string, any[]>;
  suggestedMap: Record<string, any[]>;
  currentCards: any[];
  deckCards: any[];
  givenCards: any[];
  suggested: any[];
  liked: any[];
  session: any;
  undoStack: Array<{ name: string; index: number }>;
  cache: Map<string, any>;
  animating: boolean;
  zoomed: boolean;
  wasZoomed: boolean;
  lastOverCard: { x: number; y: number } | null;
}

@Injectable({
  providedIn: 'root',
})
export class DataService {
  private readonly _state = signal<AppState>(this.getInitialState());
  readonly state = computed(() => this._state());

  private readonly adapters: Record<Mode, ModeAdapter> = {
    mtg: mtgAdapter,
    geschenke: geschenkeAdapter,
  };

  private readonly mode = signal<Mode>(this.getStoredMode() || 'mtg');

  constructor() {}

  private getInitialState(): AppState {
    return {
      mode: 'mtg',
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
      session: null,
      undoStack: [],
      cache: new Map(),
      animating: false,
      zoomed: false,
      wasZoomed: false,
      lastOverCard: null,
    };
  }

  private getStoredMode(): Mode | null {
    const stored = getStoredMode();
    return stored === 'mtg' || stored === 'geschenke' ? stored : null;
  }

  private getAdapter(): ModeAdapter {
    return this.adapters[this.mode()];
  }

  setMode(mode: Mode): void {
    this.mode.set(mode);
    setStoredMode(mode);
    this._state.update((s) => ({ ...s, mode }));
  }

  getMode(): Mode {
    return this.mode();
  }

  updateState(updater: (state: AppState) => AppState): void {
    this._state.update(updater);
  }

  getState(): AppState {
    return this._state();
  }

  async loadModeData(): Promise<void> {
    const mode = this.getMode();
    const adapter = this.getAdapter();

    // Load data based on mode
    if (mode === 'mtg') {
      await this.loadMtgData();
    } else {
      await this.loadGeschenkeData();
    }
  }

  private async loadMtgData(): Promise<void> {
    const adapter = this.getAdapter();
    const ep = adapter.endpoints();

    // Fetch data
    const [suggestionsFile, suggestedFile, likedFile, deckFile] = await Promise.all([
      this.fetchJSON(ep.suggestions),
      this.fetchJSON(ep.suggested),
      this.fetchJSON(ep.liked),
      this.fetchJSON(ep.suggestions),
    ]);

    const deckSection = (deckFile && deckFile.deck) || {};
    const metaSection = (deckFile && deckFile.meta) || {};

    this.updateState((s) => ({
      ...s,
      deckMeta: metaSection,
      decks: Object.keys(deckSection).sort(),
      currentMap: (suggestionsFile && suggestionsFile.current) || {},
      suggestedMap: (suggestedFile && suggestedFile.suggested) || {},
      likedMap: (likedFile && likedFile.liked) || {},
    }));
  }

  private async loadGeschenkeData(): Promise<void> {
    const adapter = this.getAdapter();
    const ep = adapter.endpoints();

    // Fetch data
    const [suggestionsFile, suggestedFile, likedFile] = await Promise.all([
      this.fetchJSON(ep.suggestions),
      this.fetchJSON(ep.suggested),
      this.fetchJSON(ep.liked),
    ]);

    const meta = (suggestionsFile && suggestionsFile.meta) || {};
    const given = (suggestionsFile && suggestionsFile.given) || {};

    this.updateState((s) => ({
      ...s,
      meta,
      people: Object.keys(meta).sort(),
      currentMap: (suggestionsFile && suggestionsFile.current) || {},
      suggestedMap: (suggestedFile && suggestedFile.suggested) || {},
      likedMap: (likedFile && likedFile.liked) || {},
      givenMap: given,
    }));
  }

  private async fetchJSON(path: string): Promise<any> {
    const res = await fetch(path, { cache: 'no-store' });
    if (!res.ok) {
      throw new Error(`${path}: ${res.status}`);
    }
    return await res.json();
  }
}
