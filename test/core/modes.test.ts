import { describe, it, expect } from 'vitest';
import { MODES } from '../../src/app/core/modes';
import { itemName } from '../../src/app/core/names';
import type { SwipeItem, SwipeItemObject } from '../../src/app/core/model/item';

describe('MODES registry', () => {
  it('has mtg and geschenke modes', () => {
    expect(MODES.mtg).toBeDefined();
    expect(MODES.geschenke).toBeDefined();
  });

  it('mtg mode normalizes items correctly', () => {
    const mtg = MODES.mtg;
    const item: SwipeItem = { name: '  Sol Ring  ', manaCost: '{1}{G}' };
    const normalized = mtg.normalizeItem(item);
    expect(normalized).toBe('Sol Ring');
  });

  it('geschenke mode normalizes items correctly', () => {
    const geschenke = MODES.geschenke;
    const item: SwipeItem = { name: 'Buch', description: 'Ein spannender Roman' };
    const normalized = geschenke.normalizeItem(item);
    expect(normalized).not.toBeNull();
    expect(itemName(normalized!)).toBe('Buch');
    expect((normalized as SwipeItemObject).description).toBe('Ein spannender Roman');
  });

  it('geschenke mode preserves optional rich item fields', () => {
    const geschenke = MODES.geschenke;
    const item: SwipeItem = {
      name: 'Kerze',
      description: 'Duftend',
      tags: ['wohnen', '  duft ', ''],
      image: '/__agent/image/x.png',
      icon: '🕯️',
      price: '12 €',
      junk: { deep: true },
    };
    const normalized = geschenke.normalizeItem(item) as SwipeItemObject;
    expect(normalized.description).toBe('Duftend');
    expect(normalized['tags']).toEqual(['wohnen', 'duft']);
    expect(normalized['image']).toBe('/__agent/image/x.png');
    expect(normalized['icon']).toBe('🕯️');
    expect(normalized['price']).toBe('12 €');
    expect(normalized['junk']).toBeUndefined();
  });

  it('mtg mode formats copy text correctly', () => {
    const mtg = MODES.mtg;
    const items: SwipeItem[] = ['Sol Ring', 'Command Tower'];
    const text = mtg.formatCopyText(items);
    expect(text).toBe('1x Sol Ring\n1x Command Tower');
  });

  it('geschenke mode formats copy text correctly', () => {
    const geschenke = MODES.geschenke;
    const items: SwipeItem[] = [{ name: 'Buch' }, { name: 'Kaffee' }];
    const text = geschenke.formatCopyText(items);
    expect(text).toBe('- Buch\n- Kaffee');
  });

  it('mtg applySwipe adds to suggested and liked', () => {
    const mtg = MODES.mtg;
    const state = { version: 1, suggested: [] as SwipeItem[], liked: [] as SwipeItem[] };
    const item: SwipeItem = 'Sol Ring';
    const result = mtg.applySwipe(state, item, 'like');
    expect(result.suggested.length).toBe(1);
    expect(result.liked.length).toBe(1);
    expect(result.suggested[0]).toBe('Sol Ring');
    expect(result.liked[0]).toBe('Sol Ring');
  });

  it('geschenke applySwipe adds to suggested and liked', () => {
    const geschenke = MODES.geschenke;
    const state = { version: 1, suggested: [] as SwipeItem[], liked: [] as SwipeItem[] };
    const item: SwipeItem = { name: 'Buch' };
    const result = geschenke.applySwipe(state, item, 'like');
    expect(result.suggested.length).toBe(1);
    expect(result.liked.length).toBe(1);
    expect(itemName(result.suggested[0])).toBe('Buch');
    expect(itemName(result.liked[0])).toBe('Buch');
  });
});