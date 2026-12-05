import { describe, it, expect } from 'vitest';
import { allPoolsEmpty } from '../../src/app/data/first-visit';

describe('first-visit detection', () => {
  it('is true when every pool is empty or the file is missing', () => {
    expect(allPoolsEmpty([{}, { current: {} }, null, undefined])).toBe(true);
  });

  it('is false when any key of any file carries at least one item', () => {
    expect(allPoolsEmpty([{ current: {} }, { current: { 'a': ['x'] } }])).toBe(false);
  });

  it('ignores empty arrays and wrong-typed values', () => {
    expect(allPoolsEmpty([{ current: { 'a': [], 'b': 'nope', 'c': null } }])).toBe(true);
  });
});
