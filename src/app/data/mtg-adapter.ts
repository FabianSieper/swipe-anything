/**
 * MTG mode adapter — card suggestions (keyed by Archidekt link).
 */

import type { ModeAdapter, ModeEndpoints } from './adapter';
import { postJSON } from './fetch';

/**
 * MTG mode adapter.
 */
export const mtgAdapter: ModeAdapter = {
  id: 'mtg',

  storageKey: 'swipe-mtg-deck',

  endpoints(feature?: string): ModeEndpoints {
    const prefix = feature === 'commanders' ? 'commander-' : '';
    return {
      suggestions: `/mtg/${prefix}suggestions.json`,
      suggested: `/mtg/${prefix}suggested.json`,
      liked: `/mtg/${prefix}liked.json`,
      postSuggestions: `/mtg/${prefix}suggestions`,
      postSuggested: `/mtg/${prefix}suggested`,
      postLiked: `/mtg/${prefix}liked`,
    };
  },

  currentKey(app: any): string | null {
    return app.archLink;
  },

  pickerKeys(app: any): string[] {
    return app.decks;
  },

  pickerLabel(app: any, key: string): string {
    const slug = String(key).replace(/\/+$/, '').split('/').pop() || String(key);
    const label = slug
      .split(/[^a-zA-Z0-9]+/)
      .filter(Boolean)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
    return (app.deckMeta[key] && app.deckMeta[key].name) || label;
  },

  pickerMeta(app: any, key: string): string {
    const meta = app.deckMeta[key];
    if (!meta) return '';
    const parts: string[] = [];
    if (meta.commander) parts.push(String(meta.commander));
    if (Array.isArray(meta.colors) && meta.colors.length) parts.push(meta.colors.join(' / '));
    return parts.join(' · ');
  },

  pickerInitials(app: any, key: string): string {
    const name = String(mtgAdapter.pickerLabel(app, key)).trim();
    const words = name.split(/\s+/).filter(Boolean);
    if (!words.length) return '?';
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0][0] + words[words.length - 1][0]).toUpperCase();
  },

  pickerCandidates(app: any): string[] {
    const out = app.decks.filter((link: string) => {
      const current = app.currentMap[link] || [];
      const suggested = app.suggestedMap[link] || [];
      return current.length > 0 || suggested.length > 0;
    });
    if (app.archLink && out.indexOf(app.archLink) === -1) out.push(app.archLink);
    return out;
  },

  saveCurrentCards(app: any): Promise<any> {
    const ep = mtgAdapter.endpoints(app.feature);
    return postJSON(ep.postSuggestions, { archLink: app.archLink, cards: app.currentCards }, '/mtg/suggestions');
  },

  saveSuggested(app: any): Promise<any> {
    const ep = mtgAdapter.endpoints(app.feature);
    return postJSON(ep.postSuggested, { archLink: app.archLink, suggested: app.suggested }, '/mtg/suggested');
  },

  saveLiked(app: any): Promise<any> {
    const ep = mtgAdapter.endpoints(app.feature);
    return postJSON(ep.postLiked, { archLink: app.archLink, liked: app.liked }, '/mtg/liked');
  },

  isKeyActive(app: any, key: string): boolean {
    return key === app.archLink;
  },

  setKey(app: any, key: string): void {
    app.archLink = key;
  },
};
