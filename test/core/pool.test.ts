import { describe, it, expect } from 'vitest';
import { buildPool } from '../../src/app/core/pool';
import { itemName } from '../../src/app/core/names';
import type { SwipeItem } from '../../src/app/core/model/item';

const candidates: SwipeItem[] = [
  { name: 'Sol Ring' },
  { name: 'Bloodghast' },
  { name: 'Nethroi, Apex of Death' },
  { name: 'Command Tower' },
];

/** Maps a list of items to their names for readable assertions. */
function names(items: SwipeItem[]): string[] {
  return items.map((item) => itemName(item));
}

describe('buildPool', () => {
  it('keeps items that are in no exclusion set', () => {
    const pool = buildPool(candidates, {});
    expect(names(pool)).toEqual([
      'Sol Ring',
      'Bloodghast',
      'Nethroi, Apex of Death',
      'Command Tower',
    ]);
  });

  it('returns an empty pool for empty candidates', () => {
    expect(buildPool([], {})).toEqual([]);
    expect(buildPool([], { suggested: [{ name: 'Sol Ring' }] })).toEqual([]);
  });

  it('excludes items by identity (the name fallback)', () => {
    const pool = buildPool(candidates, { suggested: [{ name: 'Nethroi, Apex of Death' }] });
    expect(names(pool)).toEqual(['Sol Ring', 'Bloodghast', 'Command Tower']);
  });

  it('exclusions match case-insensitively and trim whitespace', () => {
    const pool = buildPool(candidates, { suggested: [{ name: '  sol ring  ' }] });
    expect(names(pool)).toEqual(['Bloodghast', 'Nethroi, Apex of Death', 'Command Tower']);
  });

  it('unions every exclusion array — an item leaves on the first match', () => {
    const pool = buildPool(candidates, {
      suggested: [
        { name: 'Nethroi, Apex of Death' },
        { name: 'Command Tower' },
        { name: 'Bloodghast' },
      ],
      liked: [{ name: 'Sol Ring' }],
    });
    expect(pool).toEqual([]);
  });

  it('ignores exclusion entries and sets without usable values', () => {
    // Identity-less exclusions block nothing, and non-array sets are skipped —
    // the pool builder must not throw on partial exclusion input.
    const pool = buildPool(candidates, {
      suggested: [{ name: '   ' }],
      liked: null as unknown as SwipeItem[],
    });
    expect(names(pool)).toEqual([
      'Sol Ring',
      'Bloodghast',
      'Nethroi, Apex of Death',
      'Command Tower',
    ]);
  });
});

describe('buildPool — identity semantics (D86)', () => {
  it('same-name items with distinct ids stay distinct', () => {
    const items: SwipeItem[] = [
      { name: 'Puzzle', id: 'puzzle-a' },
      { name: 'Puzzle', id: 'puzzle-b' },
    ];
    // Only puzzle-a is swiped already — puzzle-b must stay swipable even
    // though both share the display name.
    const pool = buildPool(items, { suggested: [{ name: 'Puzzle', id: 'puzzle-a' }] });
    expect(pool).toEqual([{ name: 'Puzzle', id: 'puzzle-b' }]);
  });

  it('the id wins over the name — exclusion matches by id even when names differ', () => {
    const items: SwipeItem[] = [{ name: 'Puzzle', id: 'puzzle-a' }];
    // The exclusion carries a different display name but the same id.
    const pool = buildPool(items, { suggested: [{ name: 'Something else', id: '  PUZZLE-A  ' }] });
    expect(pool).toEqual([]);
  });

  it('exclusion suppresses EVERY copy of a duplicated name', () => {
    const dupes: SwipeItem[] = [
      { name: 'Sol Ring' },
      { name: 'Sol Ring' },
      { name: 'Lightning Bolt' },
    ];
    // Without ids the name IS the identity — both copies of an excluded
    // name leave the pool, regardless of position.
    expect(names(buildPool(dupes, { suggested: [{ name: 'Sol Ring' }] }))).toEqual(['Lightning Bolt']);
  });

  it('candidates without an identity drop out', () => {
    // An item with neither a usable id nor a name has nothing to display and
    // cannot be deduped — it never reaches the pool.
    const items: SwipeItem[] = [
      { name: 'Sol Ring' },
      { name: '   ' },
      { name: '', id: '  ' },
    ];
    const pool = buildPool(items, {});
    expect(pool).toEqual([{ name: 'Sol Ring' }]);
  });
});