import { describe, it, expect } from 'vitest';
import { allPoolsEmpty } from '../../src/app/data/first-visit';

describe('first-visit detection', () => {
  it('is true when every pool is empty or the section is missing', () => {
    expect(allPoolsEmpty([{}, {}, null, undefined])).toBe(true);
  });

  it('is false when any key of any pool carries at least one item', () => {
    expect(allPoolsEmpty([{}, { 'a': ['x'] }])).toBe(false);
  });

  it('ignores empty arrays and wrong-typed values', () => {
    expect(allPoolsEmpty([{ 'a': [], 'b': 'nope', 'c': null }])).toBe(true);
  });
});
