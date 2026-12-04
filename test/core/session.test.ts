import { describe, it, expect } from 'vitest';
import { createSession } from '../../src/app/core/session';

const solRing = { name: 'Sol Ring', manaCost: '{1}{G}' };
const bloodghast = { name: 'Bloodghast', manaCost: '{2}{B}{B}' };
const commandTower = { name: 'Command Tower', manaCost: '' };

const pool = [solRing, bloodghast, commandTower];

describe('createSession', () => {
  it('current() returns the first card and peek() returns the next', () => {
    const session = createSession(pool);
    expect(session.current()!.name).toBe('Sol Ring');
    expect(session.peek()!.name).toBe('Bloodghast');
    expect(session.peek(1)!.name).toBe('Bloodghast');
  });

  it('swipe("like") moves to the next card and records the like', () => {
    const session = createSession(pool);
    const result = session.swipe('like');
    expect(result!.card).toBe('Sol Ring');
    expect(result!.decision).toBe('like');
    expect(result!.remaining).toBe(2);
    expect(result!.liked).toBe(true);
    expect(session.current()!.name).toBe('Bloodghast');
    expect(session.likes().map((c: any) => c.name)).toEqual(['Sol Ring']);
    expect(session.disliked()).toEqual([]);
  });

  it('swipe("nope") moves to the next card and records the dislike', () => {
    const session = createSession(pool);
    const result = session.swipe('nope');
    expect(result!.card).toBe('Sol Ring');
    expect(result!.decision).toBe('nope');
    expect(result!.remaining).toBe(2);
    expect(result!.liked).toBe(false);
    expect(session.likes()).toEqual([]);
    expect(session.disliked().map((c: any) => c.name)).toEqual(['Sol Ring']);
  });

  it('swipes accumulate likes and dislikes in order', () => {
    const session = createSession(pool);
    session.swipe('like');
    session.swipe('nope');
    session.swipe('like');
    expect(session.likes().map((c: any) => c.name)).toEqual(['Sol Ring', 'Command Tower']);
    expect(session.disliked().map((c: any) => c.name)).toEqual(['Bloodghast']);
    expect(session.remaining()).toBe(0);
    expect(session.isEmpty()).toBe(true);
    expect(session.current()).toBeNull();
  });

  it('swipe on an empty session returns null and does not change the state', () => {
    const session = createSession([solRing]);
    session.swipe('like');
    const result = session.swipe('nope');
    expect(result).toBeNull();
    expect(session.likes().map((c: any) => c.name)).toEqual(['Sol Ring']);
    expect(session.remaining()).toBe(0);
  });

  it('swipe with an invalid decision throws', () => {
    const session = createSession(pool);
    expect(() => session.swipe('maybe' as any)).toThrow(TypeError);
  });

  it('peek past the end returns null', () => {
    const session = createSession([solRing]);
    expect(session.peek(1)).toBeNull();
  });

  it('initial liked list is carried into the session', () => {
    const previous = [{ name: 'Vampire Hexmage', manaCost: '{2}{B}' }];
    const session = createSession(pool, { initialLiked: previous });
    expect(session.likes().map((c: any) => c.name)).toEqual(['Vampire Hexmage']);
    expect(session.current()!.name).toBe('Sol Ring');
    expect(session.remaining()).toBe(3);
  });

  it('remaining() and total() report the pool size', () => {
    const session = createSession(pool);
    expect(session.total()).toBe(3);
    expect(session.remaining()).toBe(3);
    session.swipe('like');
    expect(session.remaining()).toBe(2);
  });
});

describe('undo', () => {
  it('restores the most recently swiped card to the pool', () => {
    const session = createSession(pool);
    session.swipe('like');
    expect(session.current()!.name).toBe('Bloodghast');
    const card = session.undo();
    expect(card!.name).toBe('Sol Ring');
    expect(session.current()!.name).toBe('Sol Ring');
    expect(session.remaining()).toBe(3);
  });

  it('removes the card from the session like list', () => {
    const session = createSession(pool);
    session.swipe('like');
    session.undo();
    expect(session.likes()).toEqual([]);
  });

  it('removes the card from the session dislike list', () => {
    const session = createSession(pool);
    session.swipe('nope');
    session.undo();
    expect(session.disliked()).toEqual([]);
  });

  it('returns null when there is nothing to undo', () => {
    const session = createSession(pool);
    expect(session.undo()).toBeNull();
  });

  it('undoes only the last swipe, not earlier ones', () => {
    const session = createSession(pool);
    session.swipe('like');
    session.swipe('nope');
    session.undo();
    expect(session.current()!.name).toBe('Bloodghast');
    expect(session.likes().map((c: any) => c.name)).toEqual(['Sol Ring']);
    expect(session.disliked()).toEqual([]);
  });
});
