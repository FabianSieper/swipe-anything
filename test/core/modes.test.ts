import { describe, it, expect } from 'vitest';
import { genericMode } from '../../src/app/core/modes';
import { itemName } from '../../src/app/core/names';
import type { SwipeItem, ModeState } from '../../src/app/core/model/item';

/** Builds an empty mode state so each test starts from a known baseline. */
function emptyState(): ModeState {
  return { version: 1, suggested: [], liked: [] };
}

describe('genericMode.normalizeItem', () => {
  it('trims the name and keeps the item', () => {
    const normalized = genericMode.normalizeItem({ name: '  Sol Ring  ' });
    expect(normalized).not.toBeNull();
    expect(itemName(normalized!)).toBe('Sol Ring');
  });

  it('returns null for null or non-object entries', () => {
    // The data layer hands over whatever it parsed — normalization must
    // never throw on junk.
    expect(genericMode.normalizeItem(null as unknown as SwipeItem)).toBeNull();
    expect(genericMode.normalizeItem('Sol Ring' as unknown as SwipeItem)).toBeNull();
    expect(genericMode.normalizeItem(42 as unknown as SwipeItem)).toBeNull();
  });

  it('returns null when the name is empty or whitespace-only', () => {
    // Without a name there is nothing to display — the item is dropped.
    expect(genericMode.normalizeItem({ name: '' })).toBeNull();
    expect(genericMode.normalizeItem({ name: '   ' })).toBeNull();
  });

  it('copies the whitelisted optional fields, trimmed', () => {
    const normalized = genericMode.normalizeItem({
      name: 'Kerze',
      id: '  kerze-erika  ',
      description: ' Duftend ',
      image: ' https://example.de/kerze.png ',
      price: ' 12 € ',
      tags: [' wohnen ', 'duft', '  '],
    })!;
    expect(normalized.id).toBe('kerze-erika');
    expect(normalized.description).toBe('Duftend');
    expect(normalized.image).toBe('https://example.de/kerze.png');
    expect(normalized.price).toBe('12 €');
    expect(normalized.tags).toEqual(['wohnen', 'duft']);
  });

  it('omits optional fields that are empty after trimming', () => {
    // Empty strings/blank tags must not ride along as keys — the canonical
    // form only carries fields that actually hold content.
    const normalized = genericMode.normalizeItem({
      name: 'Kerze',
      id: '   ',
      description: '',
      image: '  ',
      price: '',
      tags: ['  ', ''],
    })!;
    expect('id' in normalized).toBe(false);
    expect('description' in normalized).toBe(false);
    expect('image' in normalized).toBe(false);
    expect('price' in normalized).toBe(false);
    expect('tags' in normalized).toBe(false);
  });

  it('strips unknown fields (the whitelist is exhaustive)', () => {
    // R7 (D86): only id/name/description/image/tags/price reach the model —
    // legacy or junk fields (icon, manaCost, arbitrary objects) never survive.
    const raw = {
      name: 'Kerze',
      icon: '🕯️',
      manaCost: '{1}{G}',
      junk: { deep: true },
    } as unknown as SwipeItem;
    const normalized = genericMode.normalizeItem(raw)!;
    expect(normalized).toEqual({ name: 'Kerze' });
  });
});

describe('genericMode.applySwipe', () => {
  it('a like lands in suggested AND liked', () => {
    const state = genericMode.applySwipe(emptyState(), { name: 'Buch' }, 'like');
    expect(state.suggested).toHaveLength(1);
    expect(state.liked).toHaveLength(1);
    expect(itemName(state.suggested[0])).toBe('Buch');
    expect(itemName(state.liked[0])).toBe('Buch');
  });

  it('a nope lands in suggested only', () => {
    const state = genericMode.applySwipe(emptyState(), { name: 'Buch' }, 'nope');
    expect(state.suggested).toHaveLength(1);
    expect(state.liked).toHaveLength(0);
  });

  it('liking an item already in suggested adds it to liked without duplicating', () => {
    // suggested is the block-list, liked a subset of it — a later like must
    // not push the same identity into suggested twice.
    let state = genericMode.applySwipe(emptyState(), { name: 'Buch' }, 'nope');
    state = genericMode.applySwipe(state, { name: 'Buch' }, 'like');
    expect(state.suggested).toHaveLength(1);
    expect(state.liked).toHaveLength(1);
  });

  it('dedups by identity: same name (trim + case) swiped twice stays once', () => {
    let state = genericMode.applySwipe(emptyState(), { name: 'Sol Ring' }, 'like');
    state = genericMode.applySwipe(state, { name: '  sol ring  ' }, 'like');
    expect(state.suggested).toHaveLength(1);
    expect(state.liked).toHaveLength(1);
  });

  it('keeps same-name items with distinct ids apart (identity is the id)', () => {
    const a: SwipeItem = { name: 'Puzzle', id: 'puzzle-a' };
    const b: SwipeItem = { name: 'Puzzle', id: 'puzzle-b' };
    let state = genericMode.applySwipe(emptyState(), a, 'like');
    state = genericMode.applySwipe(state, b, 'like');
    // The second like is NOT swallowed by the name collision.
    expect(state.suggested).toHaveLength(2);
    expect(state.liked).toHaveLength(2);
    expect(state.liked[1].id).toBe('puzzle-b');
  });

  it('an unnormalizable item passes the state through with copied arrays', () => {
    const original = emptyState();
    original.suggested.push({ name: 'Buch' });
    const state = genericMode.applySwipe(original, { name: '   ' }, 'like');
    // Nothing recorded, but the state comes back as a fresh object so the
    // caller can never alias the old arrays.
    expect(state.suggested).toEqual([{ name: 'Buch' }]);
    expect(state.liked).toHaveLength(0);
    expect(state).not.toBe(original);
    expect(state.suggested).not.toBe(original.suggested);
  });

  it('preserves the version, defaulting to 1', () => {
    const state = genericMode.applySwipe({ version: 7, suggested: [], liked: [] }, { name: 'Buch' }, 'nope');
    expect(state.version).toBe(7);
    const defaulted = genericMode.applySwipe({ version: 0, suggested: [], liked: [] }, { name: 'Buch' }, 'nope');
    expect(defaulted.version).toBe(1);
  });

  it('does not mutate the incoming state', () => {
    const original = emptyState();
    const next = genericMode.applySwipe(original, { name: 'Buch' }, 'like');
    expect(original.suggested).toHaveLength(0);
    expect(original.liked).toHaveLength(0);
    expect(next.suggested).toHaveLength(1);
  });
});

describe('genericMode.formatCopyText', () => {
  it('D91: one trimmed name per line, no prefix', () => {
    const items: SwipeItem[] = [{ name: 'Buch' }, { name: 'Kaffee' }];
    expect(genericMode.formatCopyText(items)).toBe('Buch\nKaffee');
  });

  it('trims each name and drops whitespace-only ones', () => {
    const items: SwipeItem[] = [{ name: '  Buch  ' }, { name: '   ' }, { name: 'Kaffee' }];
    expect(genericMode.formatCopyText(items)).toBe('Buch\nKaffee');
  });

  it('returns an empty string for an empty or non-array list', () => {
    expect(genericMode.formatCopyText([])).toBe('');
    expect(genericMode.formatCopyText(null as unknown as SwipeItem[])).toBe('');
  });
});