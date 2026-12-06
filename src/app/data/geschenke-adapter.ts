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
import { itemName, itemIdentity, normalizeName } from '../core';
import { SECTION, type SectionWrite } from './db';
import { isAcceptableImageUrl, MAX_IMPORT_TAGS } from './paste-import';
import type { PasteImportErrorCode } from './paste-import';

/**
 * Normalizes a gift for case-insensitive comparison — the D74/W3 identity
 * (id with name fallback), so same-name gifts with distinct ids stay
 * distinct through swipes, pool exclusion and the liked-check.
 */
function giftKey(gift: SwipeItem): string {
  return itemIdentity(gift);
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

  /* ── paste-import contract (D74 field set) ──────────────────── */
  normalizeImportItem(raw: unknown): SwipeItem | null {
    if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const obj = raw as Record<string, unknown>;

    const id = typeof obj['id'] === 'string' ? (obj['id'] as string).trim() : '';
    const name = typeof obj['name'] === 'string' ? (obj['name'] as string).trim() : '';
    // D74: at least one of id/name must be set — without either the item
    // has neither an identity nor something to display.
    if (!id && !name) return null;

    // name is the DISPLAY text; when it is missing the id stands in, so
    // every downstream reader (itemName, cards, briefs) keeps working.
    const gift: SwipeItemObject = { name: name || id };
    if (id) gift['id'] = id;

    const description = typeof obj['description'] === 'string' ? (obj['description'] as string).trim() : '';
    if (description) gift['description'] = description;

    // image: http(s) URL only, byte-capped (D58/D76c) — anything else
    // (javascript:, data:, oversized) drops the FIELD, not the item.
    if (isAcceptableImageUrl(obj['image'])) gift['image'] = (obj['image'] as string).trim();

    // tags: strings, trimmed, empties removed, capped at 5 (D74).
    if (Array.isArray(obj['tags'])) {
      const tags = (obj['tags'] as unknown[])
        .map((t) => String(t).trim())
        .filter(Boolean)
        .slice(0, MAX_IMPORT_TAGS);
      if (tags.length) gift['tags'] = tags;
    }

    // price: own display field (kept as the agent wrote it).
    const price = typeof obj['price'] === 'string' ? (obj['price'] as string).trim() : '';
    if (price) gift['price'] = price;

    // No `icon` (D74) and no unknown fields — the whitelist is exhaustive.
    return gift;
  },

  importDedupKey(item: SwipeItem): string {
    // D74: dedup runs by `id`; the normalized name is the fallback when
    // no id was set (the name then doubles as the id).
    const obj = item as SwipeItemObject;
    const id = typeof obj['id'] === 'string' ? (obj['id'] as string).trim() : '';
    return normalizeName(id || itemName(item));
  },

  validateImportFeature(feature: unknown): PasteImportErrorCode | null {
    // Geschenke has no feature knob — a non-empty feature is a mistake.
    return feature == null || feature === '' ? null : 'feature';
  },

  importRegistration(key: string): SectionWrite<unknown>[] {
    // Person meta (empty) + group context (empty string) make the new
    // person appear in the picker; the import's items fill `current`.
    return [
      {
        family: geschenkeAdapter.id,
        feature: '',
        section: SECTION.meta,
        data: { [key]: {} },
      },
      {
        family: geschenkeAdapter.id,
        feature: '',
        section: SECTION.context,
        data: { [key]: '' },
      },
    ];
  },
};
