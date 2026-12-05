/**
 * Geschenke mode adapter — gift ideas (keyed by person slug).
 */

import type { AppView, ModeAdapter, ModeEndpoints } from './adapter';
import type { SwipeItem, SwipeItemObject } from '../core/model/item';
import { postJSON } from './fetch';

/**
 * Normalizes a gift for case-insensitive comparison.
 */
function giftKey(gift: SwipeItem): string {
  const obj = (typeof gift === 'string' ? { name: gift } : gift) as SwipeItemObject;
  return String((obj && obj.name) || '').trim().toLowerCase();
}

/**
 * Helper to check if a gift is liked.
 */
function isLiked(app: AppView, gift: SwipeItem): boolean {
  const key = giftKey(gift);
  return app.liked.some((g) => giftKey(g) === key);
}

/**
 * Geschenke mode adapter.
 */
export const geschenkeAdapter: ModeAdapter = {
  id: 'geschenke',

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

  pickerLabel(app: AppView, key: string): string {
    const meta = app.meta[key] || {};
    return (meta.name && String(meta.name).trim()) || key;
  },

  pickerMeta(app: AppView, key: string): string {
    const meta = app.meta[key] || {};
    const parts: string[] = [];
    if (meta.occasion) parts.push(String(meta.occasion));
    if (meta.budget) parts.push(String(meta.budget) + ' €');
    return parts.join(' · ');
  },

  pickerInitials(app: AppView, key: string): string {
    const name = String(geschenkeAdapter.pickerLabel(app, key)).trim();
    const words = name.split(/\s+/).filter(Boolean);
    if (!words.length) return '?';
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0][0] + words[words.length - 1][0]).toUpperCase();
  },

  pickerCandidates(app: AppView): string[] {
    const out = app.people.filter((key) => {
      const current = app.currentMap[key] || [];
      const suggested = app.suggestedMap[key] || [];
      return current.length > 0 || suggested.length > 0;
    });
    if (app.personKey && out.indexOf(app.personKey) === -1) out.push(app.personKey);
    return out;
  },

  saveCurrentCards(app: AppView): Promise<unknown> {
    return postJSON('/geschenke/suggestions', { key: app.personKey, cards: app.currentCards }, '/geschenke/suggestions');
  },

  saveSuggested(app: AppView): Promise<unknown> {
    /* suggested.json holds only not-liked gifts (disjoint from liked.json) */
    const notLiked = app.suggested.filter((gift) => !isLiked(app, gift));
    return postJSON('/geschenke/suggested', { key: app.personKey, suggested: notLiked }, '/geschenke/suggested');
  },

  saveLiked(app: AppView): Promise<unknown> {
    return postJSON('/geschenke/liked', { key: app.personKey, liked: app.liked }, '/geschenke/liked');
  },

  isKeyActive(app: AppView, key: string): boolean {
    return key === app.personKey;
  },
};