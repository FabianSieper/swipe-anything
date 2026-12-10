/**
 * first-visit.ts — allItemPoolsEmpty edge cases (R7, D86, D95).
 *
 * The how-to card is due only when NO item pool (current, suggested,
 * liked) carries an item: a drained current pool with swipe history is
 * the last stand, not a first visit (D95 — swiping everything away used
 * to bring the card back).
 */
import { describe, it, expect } from 'vitest';
import { allItemPoolsEmpty } from '../../src/app/data/first-visit';

describe('first-visit detection', () => {
  it('is true when every pool is missing or malformed', () => {
    expect(allItemPoolsEmpty(null, undefined, 42 as unknown as Record<string, unknown>)).toBe(
      true,
    );
  });

  it('is true for empty records across all pools', () => {
    expect(allItemPoolsEmpty({}, { a: [] }, undefined)).toBe(true);
    expect(allItemPoolsEmpty({ a: [], b: 'nope', c: null }, {}, { d: [] })).toBe(true);
  });

  it('is false when current carries an item', () => {
    expect(allItemPoolsEmpty({ a: ['x'] }, {}, {})).toBe(false);
    expect(allItemPoolsEmpty({ a: [], b: ['y'] }, undefined, null)).toBe(false);
  });

  it('is false when a drained current has swipe history (D95)', () => {
    expect(allItemPoolsEmpty({}, { a: ['x'] }, {})).toBe(false);
    expect(allItemPoolsEmpty({}, {}, { a: ['x'] })).toBe(false);
    expect(allItemPoolsEmpty({}, { a: [] }, { b: ['y'] })).toBe(false);
  });
});
