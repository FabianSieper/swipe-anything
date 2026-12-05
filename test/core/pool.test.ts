import { describe, it, expect } from 'vitest';
import { buildPool } from '../../src/app/core/pool';
import { itemName } from '../../src/app/core/names';
import type { SwipeItem } from '../../src/app/core/model/item';

const candidates: SwipeItem[] = [
  { name: 'Sol Ring', manaCost: '{1}{G}' },
  { name: 'Bloodghast', manaCost: '{2}{B}{B}' },
  { name: 'Nethroi, Apex of Death', manaCost: '{2}{W}{B}{G}' },
  { name: 'Command Tower', manaCost: '' },
];

function names(items: SwipeItem[]): string[] {
  return items.map((item) => itemName(item));
}

describe('buildPool', () => {
  it('keeps cards that are in no exclusion set', () => {
    const pool = buildPool(candidates, {});
    expect(names(pool)).toEqual([
      'Sol Ring',
      'Bloodghast',
      'Nethroi, Apex of Death',
      'Command Tower',
    ]);
  });

  it('excludes deck cards', () => {
    const pool = buildPool(candidates, { deck: ['Nethroi, Apex of Death'] });
    expect(names(pool)).toEqual(['Sol Ring', 'Bloodghast', 'Command Tower']);
  });

  it('excludes already-suggested cards', () => {
    const pool = buildPool(candidates, { suggested: ['Sol Ring', 'Bloodghast'] });
    expect(names(pool)).toEqual(['Nethroi, Apex of Death', 'Command Tower']);
  });

  it('exclusions match case-insensitively and trim whitespace', () => {
    const pool = buildPool(candidates, { deck: ['  sol ring  '] });
    expect(names(pool)).toEqual(['Bloodghast', 'Nethroi, Apex of Death', 'Command Tower']);
  });

  it('returns an empty array when every candidate is excluded', () => {
    const pool = buildPool(candidates, {
      deck: ['Nethroi, Apex of Death', 'Command Tower'],
      suggested: ['Sol Ring', 'Bloodghast'],
    });
    expect(pool).toEqual([]);
  });
});

describe('buildPool — generic exclusion sets', () => {
  it('excludes gifts via a given set', () => {
    const given: SwipeItem[] = [{ name: 'Sol Ring' }];
    const pool = buildPool(candidates, { given });
    expect(names(pool)).toEqual(['Bloodghast', 'Nethroi, Apex of Death', 'Command Tower']);
  });

  it('exclusions accept plain strings and objects', () => {
    const pool = buildPool(candidates, { deck: ['Sol Ring', { name: 'Bloodghast' }] });
    expect(names(pool)).toEqual(['Nethroi, Apex of Death', 'Command Tower']);
  });
});

describe('buildPool — duplicate names (REQUIREMENTS §4.2)', () => {
  it('exclusion suppresses EVERY copy of a duplicated name', () => {
    const dupes: SwipeItem[] = [
      { name: 'Sol Ring' },
      { name: 'Sol Ring' },
      { name: 'Lightning Bolt' },
    ];
    // Exclusion matches by normalized NAME, not by position: both copies of
    // an excluded name leave the pool. Duplicates stay distinct only among
    // the surviving entries (decide() removes the exact swiped index).
    expect(names(buildPool(dupes, { deck: ['Sol Ring'] }))).toEqual(['Lightning Bolt']);
    expect(names(buildPool(dupes, { suggested: ['SOL RING'] }))).toEqual(['Lightning Bolt']);
  });
});