/**
 * first-visit.ts — currentSectionIsEmpty edge cases (R7, D86).
 *
 * "Empty" deliberately means the CURRENT section only: the family-shaped
 * multi-pool check is gone, and a key whose pool is empty but which still
 * carries bookkeeping is a load-error case, not a first visit.
 */
import { describe, it, expect } from 'vitest';
import { currentSectionIsEmpty } from '../../src/app/data/first-visit';

describe('first-visit detection', () => {
  it('is true when the current section is missing or malformed', () => {
    expect(currentSectionIsEmpty(null)).toBe(true);
    expect(currentSectionIsEmpty(undefined)).toBe(true);
    expect(currentSectionIsEmpty(42 as unknown as Record<string, unknown>)).toBe(true);
  });

  it('is true for an empty record', () => {
    expect(currentSectionIsEmpty({})).toBe(true);
  });

  it('is true when every value is a non-array or an empty array', () => {
    expect(currentSectionIsEmpty({ a: [], b: 'nope', c: null, d: undefined })).toBe(true);
  });

  it('is false when any key carries at least one item', () => {
    expect(currentSectionIsEmpty({ a: ['x'] })).toBe(false);
    expect(currentSectionIsEmpty({ a: [], b: ['y'] })).toBe(false);
  });
});
