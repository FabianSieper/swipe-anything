import { describe, it, expect } from 'vitest';
import { mtgAdapter } from '../../src/app/data/mtg-adapter';
import { geschenkeAdapter } from '../../src/app/data/geschenke-adapter';

describe('MTG Adapter', () => {
  it('has correct id and storage key', () => {
    expect(mtgAdapter.id).toBe('mtg');
    expect(mtgAdapter.storageKey).toBe('swipe-mtg-deck');
  });

  it('endpoints returns correct paths', () => {
    const ep = mtgAdapter.endpoints();
    expect(ep.suggestions).toBe('/mtg/suggestions.json');
    expect(ep.suggested).toBe('/mtg/suggested.json');
    expect(ep.liked).toBe('/mtg/liked.json');
  });

  it('endpoints with feature=commanders returns commander paths', () => {
    const ep = mtgAdapter.endpoints('commanders');
    expect(ep.suggestions).toBe('/mtg/commander-suggestions.json');
    expect(ep.suggested).toBe('/mtg/commander-suggested.json');
    expect(ep.liked).toBe('/mtg/commander-liked.json');
  });

  it('pickerLabel extracts from deckMeta', () => {
    const app = {
      deckMeta: {
        'https://archidekt.com/decks/123': {
          name: 'My Deck',
          commander: 'Atraxa',
          colors: ['G', 'W'],
        },
      },
    };
    const label = mtgAdapter.pickerLabel(app, 'https://archidekt.com/decks/123');
    expect(label).toBe('My Deck');
  });

  it('pickerInitials generates correct initials', () => {
    const app = {
      deckMeta: {
        'deck-1': { name: 'Sol Ring' },
      },
    };
    const initials = mtgAdapter.pickerInitials(app, 'deck-1');
    expect(initials).toBe('SR');
  });
});

describe('Geschenke Adapter', () => {
  it('has correct id and storage key', () => {
    expect(geschenkeAdapter.id).toBe('geschenke');
    expect(geschenkeAdapter.storageKey).toBe('swipe-geschenke-person');
  });

  it('endpoints returns correct paths', () => {
    const ep = geschenkeAdapter.endpoints();
    expect(ep.suggestions).toBe('/geschenke/suggestions.json');
    expect(ep.suggested).toBe('/geschenke/suggested.json');
    expect(ep.liked).toBe('/geschenke/liked.json');
  });

  it('pickerLabel extracts from meta', () => {
    const app = {
      meta: {
        'oma-erika': {
          name: 'Oma Erika',
          occasion: 'Geburtstag',
          budget: 60,
        },
      },
    };
    const label = geschenkeAdapter.pickerLabel(app, 'oma-erika');
    expect(label).toBe('Oma Erika');
  });

  it('pickerInitials generates correct initials', () => {
    const app = {
      meta: {
        'max-mean': { name: 'Max Mustermann' },
      },
    };
    const initials = geschenkeAdapter.pickerInitials(app, 'max-mean');
    expect(initials).toBe('MM');
  });
});
