/**
 * Geschenke mode adapter — gift ideas (keyed by person slug).
 *
 * Family specifics living here (D30): gifts are objects with optional rich
 * fields, and the suggested/liked lists stay DISJOINT case-insensitively —
 * `suggested` holds only the not-liked gifts (the server used to filter
 * this on every write; the client now does it in buildWrites, D35).
 */

import type { AppView, ModeAdapter, SeedImport } from './adapter';
import type { SwipeItem, SwipeItemObject } from '../core/model/item';
import { SECTION, type SectionWrite } from './db';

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

  seedImports(): SeedImport[] {
    // All sections are feature-less (''): geschenke has no feature knob.
    return [
      { file: 'geschenke/suggestions.json', feature: '', section: SECTION.current, field: 'current' },
      { file: 'geschenke/suggestions.json', feature: '', section: SECTION.given, field: 'given' },
      { file: 'geschenke/suggestions.json', feature: '', section: SECTION.meta, field: 'meta' },
      { file: 'geschenke/suggested.json', feature: '', section: SECTION.suggested, field: 'suggested' },
      { file: 'geschenke/liked.json', feature: '', section: SECTION.liked, field: 'liked' },
    ];
  },

  buildWrites(app: AppView): SectionWrite<SwipeItem[]>[] {
    const key = app.personKey;
    if (!key) return [];
    // suggested.json holds only not-liked gifts (disjoint from liked).
    const notLiked = app.suggested.filter((gift) => !isLiked(app, gift));
    return [
      {
        family: geschenkeAdapter.id,
        feature: '',
        section: SECTION.suggested,
        data: { ...app.suggestedMap, [key]: notLiked },
      },
      {
        family: geschenkeAdapter.id,
        feature: '',
        section: SECTION.liked,
        data: { ...app.likedMap, [key]: app.liked },
      },
      {
        family: geschenkeAdapter.id,
        feature: '',
        section: SECTION.current,
        data: { ...app.currentMap, [key]: app.currentCards },
      },
    ];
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

  isKeyActive(app: AppView, key: string): boolean {
    return key === app.personKey;
  },
};
