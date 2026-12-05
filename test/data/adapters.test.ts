import { describe, it, expect } from 'vitest';
import { mtgAdapter } from '../../src/app/data/mtg-adapter';
import { geschenkeAdapter } from '../../src/app/data/geschenke-adapter';
import { STORAGE_KEYS } from '../../src/app/data/storage';
import type { AppView } from '../../src/app/data/adapter';

/** A POST captured by the fetch mock below. */
interface CapturedPost {
  url: string;
  body: unknown;
}

/**
 * Mocks global fetch, records every POST (url + parsed body) and answers
 * with an empty success payload.
 */
function capturePosts(): CapturedPost[] {
  const posts: CapturedPost[] = [];
  globalThis.fetch = (async (input: any, init: any) => {
    const url = String(input);
    if (init && init.method === 'POST') {
      posts.push({ url, body: JSON.parse(String(init.body)) });
    }
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  }) as unknown as typeof fetch;
  return posts;
}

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

  it('endpoints returns correct paths', () => {
    const ep = mtgAdapter.endpoints();
    expect(ep.suggestions).toBe('/mtg/suggestions.json');
    expect(ep.suggested).toBe('/mtg/suggested.json');
    expect(ep.liked).toBe('/mtg/liked.json');
    expect(ep.postSuggestions).toBe('/mtg/suggestions');
    expect(ep.postSuggested).toBe('/mtg/suggested');
    expect(ep.postLiked).toBe('/mtg/liked');
  });

  it('endpoints with feature=commanders returns commander paths', () => {
    const ep = mtgAdapter.endpoints('commanders');
    expect(ep.suggestions).toBe('/mtg/commander-suggestions.json');
    expect(ep.suggested).toBe('/mtg/commander-suggested.json');
    expect(ep.liked).toBe('/mtg/commander-liked.json');
    expect(ep.postSuggestions).toBe('/mtg/commander-suggestions');
    expect(ep.postSuggested).toBe('/mtg/commander-suggested');
    expect(ep.postLiked).toBe('/mtg/commander-liked');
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

  it('saves post to the endpoint of the active feature with the right body', async () => {
    const posts = capturePosts();

    const app = appView({
      feature: 'commanders',
      archLink: 'd1',
      currentCards: ['Urza'],
      suggested: ['Teferi'],
      liked: ['Atraxa'],
    });
    await mtgAdapter.saveCurrentCards(app);
    await mtgAdapter.saveSuggested(app);
    await mtgAdapter.saveLiked(app);

    expect(posts).toEqual([
      { url: '/mtg/commander-suggestions', body: { archLink: 'd1', cards: ['Urza'] } },
      { url: '/mtg/commander-suggested', body: { archLink: 'd1', suggested: ['Teferi'] } },
      { url: '/mtg/commander-liked', body: { archLink: 'd1', liked: ['Atraxa'] } },
    ]);
  });
});

describe('Geschenke Adapter', () => {
  it('has the correct id and storage key', () => {
    expect(geschenkeAdapter.id).toBe('geschenke');
    expect(STORAGE_KEYS.geschenkePerson).toBe('swipe-geschenke-person');
  });

  it('endpoints returns correct paths', () => {
    const ep = geschenkeAdapter.endpoints();
    expect(ep.suggestions).toBe('/geschenke/suggestions.json');
    expect(ep.suggested).toBe('/geschenke/suggested.json');
    expect(ep.liked).toBe('/geschenke/liked.json');
    expect(ep.postSuggestions).toBe('/geschenke/suggestions');
    expect(ep.postSuggested).toBe('/geschenke/suggested');
    expect(ep.postLiked).toBe('/geschenke/liked');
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

  it('saves post the right bodies — suggested excludes liked gifts', async () => {
    const posts = capturePosts();

    const app = appView({
      personKey: 'oma',
      currentCards: [{ name: 'Puzzle' }],
      suggested: [{ name: 'Candle' }, { name: 'Flowers' }],
      liked: [{ name: 'flowers' }], // case-insensitive match removes it
    });
    await geschenkeAdapter.saveCurrentCards(app);
    await geschenkeAdapter.saveSuggested(app);
    await geschenkeAdapter.saveLiked(app);

    expect(posts).toEqual([
      { url: '/geschenke/suggestions', body: { key: 'oma', cards: [{ name: 'Puzzle' }] } },
      { url: '/geschenke/suggested', body: { key: 'oma', suggested: [{ name: 'Candle' }] } },
      { url: '/geschenke/liked', body: { key: 'oma', liked: [{ name: 'flowers' }] } },
    ]);
  });
});