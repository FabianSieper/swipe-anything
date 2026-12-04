import { describe, it, expect } from 'vitest';
import { buildPool } from '../../src/app/core/pool';

const candidates = [
  { name: 'Sol Ring', manaCost: '{1}{G}' },
  { name: 'Bloodghast', manaCost: '{2}{B}{B}' },
  { name: 'Nethroi, Apex of Death', manaCost: '{2}{W}{B}{G}' },
  { name: 'Command Tower', manaCost: '' },
];

describe('buildPool', () => {
  it('keeps cards that are in no exclusion set', () => {
    const pool = buildPool(candidates, {});
    expect(pool.map((c: any) => c.name)).toEqual([
      'Sol Ring',
      'Bloodghast',
      'Nethroi, Apex of Death',
      'Command Tower',
    ]);
  });

  it('excludes deck cards', () => {
    const pool = buildPool(candidates, { deck: ['Nethroi, Apex of Death'] });
    expect(pool.map((c: any) => c.name)).toEqual(['Sol Ring', 'Bloodghast', 'Command Tower']);
  });

  it('excludes already-suggested cards', () => {
    const pool = buildPool(candidates, { suggested: ['Sol Ring', 'Bloodghast'] });
    expect(pool.map((c: any) => c.name)).toEqual(['Nethroi, Apex of Death', 'Command Tower']);
  });

  it('exclusions match case-insensitively and trim whitespace', () => {
    const pool = buildPool(candidates, { deck: ['  sol ring  '] });
    expect(pool.map((c: any) => c.name)).toEqual(['Bloodghast', 'Nethroi, Apex of Death', 'Command Tower']);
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
    const given = [{ name: 'Sol Ring' }];
    const pool = buildPool(candidates, { given });
    expect(pool.map((c: any) => c.name)).toEqual(['Bloodghast', 'Nethroi, Apex of Death', 'Command Tower']);
  });

  it('exclusions accept plain strings and objects', () => {
    const pool = buildPool(candidates, { deck: ['Sol Ring', { name: 'Bloodghast' }] });
    expect(pool.map((c: any) => c.name)).toEqual(['Nethroi, Apex of Death', 'Command Tower']);
  });
});
