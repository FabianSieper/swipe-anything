import { describe, it, expect } from 'vitest';
import { MODES } from '../../src/app/core/modes';

describe('MODES registry', () => {
  it('has mtg and geschenke modes', () => {
    expect(MODES.mtg).toBeDefined();
    expect(MODES.geschenke).toBeDefined();
  });

  it('mtg mode normalizes items correctly', () => {
    const mtg = MODES.mtg;
    const item = { name: '  Sol Ring  ', manaCost: '{1}{G}' };
    const normalized = mtg.normalizeItem(item as any);
    expect(normalized).toBe('Sol Ring');
  });

  it('geschenke mode normalizes items correctly', () => {
    const geschenke = MODES.geschenke;
    const item = { name: 'Buch', description: 'Ein spannender Roman' };
    const normalized = geschenke.normalizeItem(item as any);
    expect((normalized as any).name).toBe('Buch');
    expect((normalized as any).description).toBe('Ein spannender Roman');
  });

  it('mtg mode formats copy text correctly', () => {
    const mtg = MODES.mtg;
    const items = ['Sol Ring', 'Command Tower'];
    const text = mtg.formatCopyText(items);
    expect(text).toBe('1x Sol Ring\n1x Command Tower');
  });

  it('geschenke mode formats copy text correctly', () => {
    const geschenke = MODES.geschenke;
    const items = [{ name: 'Buch' }, { name: 'Kaffee' }];
    const text = geschenke.formatCopyText(items);
    expect(text).toBe('- Buch\n- Kaffee');
  });

  it('mtg applySwipe adds to suggested and liked', () => {
    const mtg = MODES.mtg;
    const state = { version: 1, suggested: [], liked: [] };
    const item = 'Sol Ring';
    const result = mtg.applySwipe(state, item, 'like');
    expect(result.suggested.length).toBe(1);
    expect(result.liked.length).toBe(1);
    expect(result.suggested[0]).toBe('Sol Ring');
    expect(result.liked[0]).toBe('Sol Ring');
  });

  it('geschenke applySwipe adds to suggested and liked', () => {
    const geschenke = MODES.geschenke;
    const state = { version: 1, suggested: [], liked: [] };
    const item = { name: 'Buch' };
    const result = geschenke.applySwipe(state, item, 'like');
    expect(result.suggested.length).toBe(1);
    expect(result.liked.length).toBe(1);
    expect((result.suggested[0] as any).name).toBe('Buch');
    expect((result.liked[0] as any).name).toBe('Buch');
  });
});
