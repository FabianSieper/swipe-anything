import { describe, it, expect } from 'vitest';
import { mtgAdapter } from '../../src/app/data/mtg-adapter';
import { geschenkeAdapter } from '../../src/app/data/geschenke-adapter';
import { STORAGE_KEYS } from '../../src/app/data/storage';
import { SECTION } from '../../src/app/data/db';
import type { AppView } from '../../src/app/data/adapter';

/**
 * Adapter unit tests (R1b): adapters no longer talk HTTP — they translate
 * the AppView into IndexedDB section writes (buildWrites) and map the
 * shipped seed files onto sections (seedImports). Picker helpers are pure
 * and stay as they were.
 */

/** Builds an empty AppView, overridden per test. */
function appView(overrides: Partial<AppView> = {}): AppView {
  return {
    feature: 'cards',
    archLink: null,
    personKey: null,
    decks: [],
    people: [],
    meta: {},
    deckMeta: {},
    currentMap: {},
    suggestedMap: {},
    likedMap: {},
    currentCards: [],
    deckCards: [],
    givenCards: [],
    suggested: [],
    liked: [],
    ...overrides,
  };
}

describe('MTG Adapter', () => {
  it('has the correct id and storage key', () => {
    expect(mtgAdapter.id).toBe('mtg');
    expect(STORAGE_KEYS.mtgDeck).toBe('swipe-mtg-deck');
  });

  it('seedImports maps every shipped seed file onto its sections', () => {
    expect(mtgAdapter.seedImports()).toEqual([
      { file: 'mtg/suggestions.json', feature: 'cards', section: SECTION.current, field: 'current' },
      { file: 'mtg/suggestions.json', feature: '', section: SECTION.deck, field: 'deck' },
      { file: 'mtg/suggestions.json', feature: '', section: SECTION.meta, field: 'meta' },
      { file: 'mtg/commander-suggestions.json', feature: 'commanders', section: SECTION.current, field: 'current' },
      { file: 'mtg/suggested.json', feature: 'cards', section: SECTION.suggested, field: 'suggested' },
      { file: 'mtg/liked.json', feature: 'cards', section: SECTION.liked, field: 'liked' },
      { file: 'mtg/commander-suggested.json', feature: 'commanders', section: SECTION.suggested, field: 'suggested' },
      { file: 'mtg/commander-liked.json', feature: 'commanders', section: SECTION.liked, field: 'liked' },
    ]);
  });

  it('buildWrites returns no writes without an active key', () => {
    expect(mtgAdapter.buildWrites(appView())).toEqual([]);
  });

  it('buildWrites writes the active key lists, merging over the existing maps', () => {
    const app = appView({
      feature: 'commanders',
      archLink: 'd1',
      currentCards: ['Urza'],
      suggested: ['Teferi'],
      liked: ['Atraxa'],
      suggestedMap: { d0: ['Kept'] },
      likedMap: { d0: ['Kept liked'] },
      currentMap: { d0: ['Kept current'] },
    });
    // Section writes replace whole records: without the merge, every persist
    // would wipe the other keys' lists.
    expect(mtgAdapter.buildWrites(app)).toEqual([
      { family: 'mtg', feature: 'commanders', section: SECTION.suggested, data: { d0: ['Kept'], d1: ['Teferi'] } },
      { family: 'mtg', feature: 'commanders', section: SECTION.liked, data: { d0: ['Kept liked'], d1: ['Atraxa'] } },
      { family: 'mtg', feature: 'commanders', section: SECTION.current, data: { d0: ['Kept current'], d1: ['Urza'] } },
    ]);
  });

  it('buildWrites keeps liked items in suggested (MTG full-block-list semantics)', () => {
    const app = appView({ archLink: 'd1', suggested: ['A', 'B'], liked: ['B'] });
    const writes = mtgAdapter.buildWrites(app);
    expect(writes.find((w) => w.section === SECTION.suggested)?.data).toEqual({ d1: ['A', 'B'] });
  });

  it('pickerLabel prefers deckMeta name, falls back to the slug', () => {
    const app = appView({
      deckMeta: {
        'https://archidekt.com/decks/123': {
          name: 'My Deck',
          commander: 'Atraxa',
          colors: ['G', 'W'],
        },
      },
    });
    expect(mtgAdapter.pickerLabel(app, 'https://archidekt.com/decks/123')).toBe('My Deck');
    expect(mtgAdapter.pickerLabel(app, 'https://archidekt.com/decks/mono-green')).toBe('Mono Green');
  });

  it('pickerMeta joins commander and colors', () => {
    const app = appView({
      deckMeta: { d1: { commander: 'Atraxa', colors: ['G', 'W'] } },
    });
    expect(mtgAdapter.pickerMeta(app, 'd1')).toBe('Atraxa · G / W');
  });

  it('pickerInitials generates correct initials', () => {
    const app = appView({
      deckMeta: { 'deck-1': { name: 'Sol Ring' } },
    });
    expect(mtgAdapter.pickerInitials(app, 'deck-1')).toBe('SR');
  });

  it('pickerCandidates lists keys with data, plus the active key', () => {
    const app = appView({
      decks: ['d1', 'd2', 'd3'],
      currentMap: { d1: ['Sol Ring'], d2: [] },
      suggestedMap: { d3: ['Counterspell'] },
      archLink: 'd9',
    });
    expect(mtgAdapter.pickerCandidates(app)).toEqual(['d1', 'd3', 'd9']);
  });
});

describe('Geschenke Adapter', () => {
  it('has the correct id and storage key', () => {
    expect(geschenkeAdapter.id).toBe('geschenke');
    expect(STORAGE_KEYS.geschenkePerson).toBe('swipe-geschenke-person');
  });

  it('seedImports maps every shipped seed file onto its sections', () => {
    expect(geschenkeAdapter.seedImports()).toEqual([
      { file: 'geschenke/suggestions.json', feature: '', section: SECTION.current, field: 'current' },
      { file: 'geschenke/suggestions.json', feature: '', section: SECTION.given, field: 'given' },
      { file: 'geschenke/suggestions.json', feature: '', section: SECTION.meta, field: 'meta' },
      { file: 'geschenke/suggested.json', feature: '', section: SECTION.suggested, field: 'suggested' },
      { file: 'geschenke/liked.json', feature: '', section: SECTION.liked, field: 'liked' },
    ]);
  });

  it('buildWrites returns no writes without an active key', () => {
    expect(geschenkeAdapter.buildWrites(appView())).toEqual([]);
  });

  it('buildWrites filters liked out of suggested AND merges over the existing maps', () => {
    const app = appView({
      personKey: 'oma',
      currentCards: [{ name: 'Puzzle' }],
      suggested: [{ name: 'Candle' }, { name: 'Flowers' }],
      liked: [{ name: 'flowers' }], // case-insensitive match removes it
      suggestedMap: { ben: [{ name: 'Kept' }] },
      likedMap: { ben: [{ name: 'Kept liked' }] },
      currentMap: { ben: [{ name: 'Kept current' }] },
    });
    expect(geschenkeAdapter.buildWrites(app)).toEqual([
      { family: 'geschenke', feature: '', section: SECTION.suggested, data: { ben: [{ name: 'Kept' }], oma: [{ name: 'Candle' }] } },
      { family: 'geschenke', feature: '', section: SECTION.liked, data: { ben: [{ name: 'Kept liked' }], oma: [{ name: 'flowers' }] } },
      { family: 'geschenke', feature: '', section: SECTION.current, data: { ben: [{ name: 'Kept current' }], oma: [{ name: 'Puzzle' }] } },
    ]);
  });

  it('pickerLabel prefers the meta name, falls back to the key', () => {
    const app = appView({
      meta: { 'oma-erika': { name: 'Oma Erika', occasion: 'Geburtstag', budget: 60 } },
    });
    expect(geschenkeAdapter.pickerLabel(app, 'oma-erika')).toBe('Oma Erika');
    expect(geschenkeAdapter.pickerLabel(app, 'max')).toBe('max');
  });

  it('pickerMeta joins occasion and budget', () => {
    const app = appView({
      meta: { oma: { occasion: 'Geburtstag', budget: 50 } },
    });
    expect(geschenkeAdapter.pickerMeta(app, 'oma')).toBe('Geburtstag · 50 €');
  });

  it('pickerInitials generates correct initials', () => {
    const app = appView({
      meta: { 'max-mean': { name: 'Max Mustermann' } },
    });
    expect(geschenkeAdapter.pickerInitials(app, 'max-mean')).toBe('MM');
  });

  it('pickerCandidates lists keys with data, plus the active key', () => {
    const app = appView({
      people: ['oma', 'max', 'lisa'],
      currentMap: { oma: [{ name: 'Puzzle' }], max: [] },
      suggestedMap: { lisa: [{ name: 'Kaffee' }] },
      personKey: 'ben',
    });
    expect(geschenkeAdapter.pickerCandidates(app)).toEqual(['oma', 'lisa', 'ben']);
  });
});
