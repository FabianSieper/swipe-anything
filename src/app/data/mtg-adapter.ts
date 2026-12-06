/**
 * MTG mode adapter — card suggestions (keyed by Archidekt link).
 *
 * Family specifics living here (D30): cards are plain strings, the deck and
 * meta lists are shared across both features (sectionId feature ''), and a
 * swipe writes the FULL block-list into `suggested` (liked items stay in it —
 * the export/`disliked` semantics depend on that, §6.6).
 */

import type { AppView, ModeAdapter, SeedImport } from './adapter';
import type { SwipeItem } from '../core/model/item';
import { itemName, normalizeName } from '../core';
import { SECTION, type SectionWrite } from './db';
import type { PasteImportErrorCode } from './paste-import';

/**
 * MTG mode adapter.
 */
export const mtgAdapter: ModeAdapter = {
  id: 'mtg',

  seedImports(): SeedImport[] {
    // The base suggestions.json carries the per-feature card pool plus the
    // SHARED deck/meta lists (feature ''); the commander file contributes
    // only its card pool (its own deck/meta fields ship empty and are
    // intentionally not imported).
    return [
      { file: 'mtg/suggestions.json', feature: 'cards', section: SECTION.current, field: 'current' },
      { file: 'mtg/suggestions.json', feature: '', section: SECTION.deck, field: 'deck' },
      { file: 'mtg/suggestions.json', feature: '', section: SECTION.meta, field: 'meta' },
      { file: 'mtg/commander-suggestions.json', feature: 'commanders', section: SECTION.current, field: 'current' },
      { file: 'mtg/suggested.json', feature: 'cards', section: SECTION.suggested, field: 'suggested' },
      { file: 'mtg/liked.json', feature: 'cards', section: SECTION.liked, field: 'liked' },
      { file: 'mtg/commander-suggested.json', feature: 'commanders', section: SECTION.suggested, field: 'suggested' },
      { file: 'mtg/commander-liked.json', feature: 'commanders', section: SECTION.liked, field: 'liked' },
    ];
  },

  buildWrites(app: AppView): SectionWrite<SwipeItem[]>[] {
    const key = app.archLink;
    if (!key) return [];
    const feature = app.feature;
    return [
      {
        family: mtgAdapter.id,
        feature,
        section: SECTION.suggested,
        // Full block-list: liked items stay in suggested (MTG semantics).
        data: { ...app.suggestedMap, [key]: app.suggested },
      },
      {
        family: mtgAdapter.id,
        feature,
        section: SECTION.liked,
        data: { ...app.likedMap, [key]: app.liked },
      },
      {
        family: mtgAdapter.id,
        feature,
        section: SECTION.current,
        data: { ...app.currentMap, [key]: app.currentCards },
      },
    ];
  },

  pickerLabel(app: AppView, key: string): string {
    const slug = String(key).replace(/\/+$/, '').split('/').pop() || String(key);
    const label = slug
      .split(/[^a-zA-Z0-9]+/)
      .filter(Boolean)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
    return (app.deckMeta[key] && app.deckMeta[key].name) || label;
  },

  pickerMeta(app: AppView, key: string): string {
    const meta = app.deckMeta[key];
    if (!meta) return '';
    const parts: string[] = [];
    if (meta.commander) parts.push(String(meta.commander));
    if (Array.isArray(meta.colors) && meta.colors.length) parts.push(meta.colors.join(' / '));
    return parts.join(' · ');
  },

  pickerInitials(app: AppView, key: string): string {
    const name = String(mtgAdapter.pickerLabel(app, key)).trim();
    const words = name.split(/\s+/).filter(Boolean);
    if (!words.length) return '?';
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0][0] + words[words.length - 1][0]).toUpperCase();
  },

  pickerCandidates(app: AppView): string[] {
    const out = app.decks.filter((link) => {
      const current = app.currentMap[link] || [];
      const suggested = app.suggestedMap[link] || [];
      return current.length > 0 || suggested.length > 0;
    });
    if (app.archLink && out.indexOf(app.archLink) === -1) out.push(app.archLink);
    return out;
  },

  isKeyActive(app: AppView, key: string): boolean {
    return key === app.archLink;
  },

  /* ── paste-import contract ──────────────────────────────────── */
  normalizeImportItem(raw: unknown): SwipeItem | null {
    // MTG items are plain card names; an object form (with a name) is
    // accepted and reduced to its name — the card pool is name-only.
    const name = String(itemName(raw as SwipeItem)).trim();
    return name || null;
  },

  importDedupKey(item: SwipeItem): string {
    // The card name IS the identity (string = id = name).
    return normalizeName(itemName(item));
  },

  validateImportFeature(feature: unknown): PasteImportErrorCode | null {
    // MTG payloads must name their feature — the card pool is per feature.
    return feature === 'cards' || feature === 'commanders' ? null : 'feature';
  },

  importRegistration(key: string): SectionWrite<unknown>[] {
    // The shared deck list (feature '') registers the key so it shows up
    // in the picker; the empty list means "no owned cards declared".
    return [
      {
        family: mtgAdapter.id,
        feature: '',
        section: SECTION.deck,
        data: { [key]: [] },
      },
    ];
  },
};
