/**
 * Geschenke mode adapter — gift ideas (keyed by person slug).
 */

import type { ModeAdapter, ModeEndpoints } from './adapter';
import { postJSON } from './fetch';

/**
 * Helper to check if a gift is liked.
 */
function isLiked(app: any, gift: any): boolean {
  const key = String((gift && gift.name) || '').trim().toLowerCase();
  return app.liked.some((g: any) => {
    return String((g && g.name) || '').trim().toLowerCase() === key;
  });
}

/**
 * Geschenke mode adapter.
 */
export const geschenkeAdapter: ModeAdapter = {
  id: 'geschenke',

  storageKey: 'swipe-geschenke-person',

  endpoints(): ModeEndpoints {
    return {
      suggestions: '/geschenke/suggestions.json',
      suggested: '/geschenke/suggested.json',
      liked: '/geschenke/liked.json',
      postSuggestions: '/geschenke/suggestions',
      postSuggested: '/geschenke/suggested',
      postLiked: '/geschenke/liked',
    };
  },

  currentKey(app: any): string | null {
    return app.personKey;
  },

  pickerKeys(app: any): string[] {
    return app.people;
  },

  pickerLabel(app: any, key: string): string {
    const meta = app.meta[key] || {};
    return (meta.name && String(meta.name).trim()) || key;
  },

  pickerMeta(app: any, key: string): string {
    const meta = app.meta[key] || {};
    const parts: string[] = [];
    if (meta.occasion) parts.push(String(meta.occasion));
    if (meta.budget) parts.push(String(meta.budget) + ' €');
    return parts.join(' · ');
  },

  pickerInitials(app: any, key: string): string {
    const name = String(geschenkeAdapter.pickerLabel(app, key)).trim();
    const words = name.split(/\s+/).filter(Boolean);
    if (!words.length) return '?';
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0][0] + words[words.length - 1][0]).toUpperCase();
  },

  pickerCandidates(app: any): string[] {
    const out = app.people.filter((key: string) => {
      const current = app.currentMap[key] || [];
      const suggested = app.suggestedMap[key] || [];
      return current.length > 0 || suggested.length > 0;
    });
    if (app.personKey && out.indexOf(app.personKey) === -1) out.push(app.personKey);
    return out;
  },

  saveCurrentCards(app: any): Promise<any> {
    return postJSON('/geschenke/suggestions', { key: app.personKey, cards: app.currentCards }, '/geschenke/suggestions');
  },

  saveSuggested(app: any): Promise<any> {
    /* suggested.json holds only not-liked gifts (disjoint from liked.json) */
    const notLiked = app.suggested.filter((gift: any) => !isLiked(app, gift));
    return postJSON('/geschenke/suggested', { key: app.personKey, suggested: notLiked }, '/geschenke/suggested');
  },

  saveLiked(app: any): Promise<any> {
    return postJSON('/geschenke/liked', { key: app.personKey, liked: app.liked }, '/geschenke/liked');
  },

  isKeyActive(app: any, key: string): boolean {
    return key === app.personKey;
  },

  setKey(app: any, key: string): void {
    app.personKey = key;
  },
};
