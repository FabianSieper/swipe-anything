import { describe, it, expect } from 'vitest';
import { CATEGORIES, categoryById, migrateStoredCategory } from '../../src/app/data/categories';

describe('category registry', () => {
  it('registers MTG cards, MTG commanders and Geschenke as peers', () => {
    expect(CATEGORIES.map((c) => c.id)).toEqual(['mtg-cards', 'mtg-commanders', 'geschenke']);
    // MTG categories share the mtg family (adapter + strings); commanders
    // differ only by the feature knob.
    const [cards, commanders, geschenke] = CATEGORIES;
    expect(cards.family).toBe('mtg');
    expect(cards.feature).toBe('cards');
    expect(commanders.family).toBe('mtg');
    expect(commanders.feature).toBe('commanders');
    expect(geschenke.family).toBe('geschenke');
    expect(geschenke.feature).toBeUndefined();
  });

  it('every category carries localized names for both languages', () => {
    for (const cat of CATEGORIES) {
      expect(cat.name.en, cat.id).toBeTruthy();
      expect(cat.name.de, cat.id).toBeTruthy();
      expect(cat.emoji, cat.id).toBeTruthy();
    }
  });

  it('looks categories up by id', () => {
    expect(categoryById('geschenke')?.id).toBe('geschenke');
    expect(categoryById('nope')).toBeUndefined();
  });

  it('migrates legacy stored values and rejects unknown ones', () => {
    expect(migrateStoredCategory('mtg')).toBe('mtg-cards');
    expect(migrateStoredCategory('mtg-commanders')).toBe('mtg-commanders');
    expect(migrateStoredCategory('geschenke')).toBe('geschenke');
    expect(migrateStoredCategory('commanders')).toBeNull();
  });
});
