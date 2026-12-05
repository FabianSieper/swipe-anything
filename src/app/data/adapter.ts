/**
 * Mode adapter interface — encapsulates mode-specific data operations.
 *
 * The persistence boundary is fully typed: adapters read and write an
 * `AppView` (the plain object projection of the app state) — no `any` at the
 * edge where user data hits the wire.
 */

import type { SwipeItem } from '../core/model/item';

/**
 * Endpoint configuration for a mode.
 */
export interface ModeEndpoints {
  suggestions: string;
  suggested: string;
  liked: string;
  postSuggestions: string;
  postSuggested: string;
  postLiked: string;
}

/**
 * Deck metadata (MTG) — as stored in suggestions.json `meta[archLink]`.
 */
export interface DeckMeta {
  name?: string | null;
  commander?: string | null;
  colors?: string[];
  colorIdentity?: string[];
}

/**
 * Person metadata (Geschenke) — as stored in suggestions.json `meta[personKey]`.
 */
export interface PersonMeta {
  name?: string | null;
  occasion?: string | null;
  age?: number | null;
  interests?: string | null;
  budget?: number | null;
  notes?: string | null;
}

/**
 * The plain object view of the app state that adapters read from (they are
 * written against the reference `app` shape). Reads only — key mutation goes
 * through the service.
 */
export interface AppView {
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
}

/**
 * Mode adapter — defines how a mode loads, saves, and formats its data.
 */
export interface ModeAdapter {
  id: string;
  endpoints(feature?: string): ModeEndpoints;
  pickerLabel(app: AppView, key: string): string;
  pickerMeta(app: AppView, key: string): string;
  pickerInitials(app: AppView, key: string): string;
  pickerCandidates(app: AppView): string[];
  saveCurrentCards(app: AppView): Promise<unknown>;
  saveSuggested(app: AppView): Promise<unknown>;
  saveLiked(app: AppView): Promise<unknown>;
  isKeyActive(app: AppView, key: string): boolean;
}