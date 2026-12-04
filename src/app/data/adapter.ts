/**
 * Mode adapter interface — encapsulates mode-specific data operations.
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
 * Mode adapter — defines how a mode loads, saves, and formats its data.
 */
export interface ModeAdapter {
  id: string;
  storageKey: string;
  endpoints(feature?: string): ModeEndpoints;
  currentKey(app: any): string | null;
  pickerKeys(app: any): string[];
  pickerLabel(app: any, key: string): string;
  pickerMeta(app: any, key: string): string;
  pickerInitials(app: any, key: string): string;
  pickerCandidates(app: any): string[];
  saveCurrentCards(app: any): Promise<any>;
  saveSuggested(app: any): Promise<any>;
  saveLiked(app: any): Promise<any>;
  isKeyActive(app: any, key: string): boolean;
  setKey(app: any, key: string): void;
}
