/**
 * card-lookup.ts — the direct Scryfall lookup (R5).
 *
 * Runs against fake-indexeddb (vitest setupFiles) for the real IDB cache
 * and injectable fetch/now for the network + clock. Every test reloads
 * the modules (vi.resetModules) so the module-level backoff deadline
 * starts fresh; card names are unique per test so the persistent
 * fake-indexeddb cache cannot cross-contaminate.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type LookupCardFn = typeof import('../../src/app/data/card-lookup').lookupCard;
type DbModule = typeof import('../../src/app/data/db');
type CardLookupModule = typeof import('../../src/app/data/card-lookup');

/** Minimal Response stand-in — the lookup only reads ok/status/headers/json. */
function response(
  body: unknown,
  init: { status?: number; headers?: Record<string, string> } = {},
): Response {
  const status = init.status ?? 200;
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (k: string) => init.headers?.[k.toLowerCase()] ?? null },
    json: async () => body,
  } as unknown as Response;
}

/** A Scryfall card object (search hits and /named share the shape). */
function scryfallCard(name: string, extra: Record<string, unknown> = {}) {
  return { name, mana_cost: '{2}{R}', type_line: 'Instant', oracle_text: 'Draw.', ...extra };
}

describe('card lookup', () => {
  let lookupCard: LookupCardFn;
  let cardLookup: CardLookupModule;
  let db: DbModule;
  let nowValue: number;

  beforeEach(async () => {
    vi.resetModules();
    cardLookup = await import('../../src/app/data/card-lookup');
    ({ lookupCard } = cardLookup);
    db = await import('../../src/app/data/db');
    nowValue = 1_000_000;
  });

  afterEach(async () => {
    vi.doUnmock('../../src/app/data/db');
    await db.closeDatabase();
  });

  /** A fetch stub recording its calls; returns the queued responses. */
  function fetchStub(...responses: Response[]) {
    const calls: string[] = [];
    const fn = vi.fn(async (url: string | URL | Request) => {
      calls.push(String(url));
      const next = responses.shift();
      if (!next) throw new Error(`unexpected fetch: ${String(url)}`);
      return next;
    });
    return { fn: fn as unknown as typeof fetch, calls };
  }

  it('pins the cache TTL at 24 h', () => {
    expect(cardLookup.CARD_CACHE_TTL_MS).toBe(24 * 60 * 60 * 1000);
  });

  it('answers a fresh IDB entry without any network', async () => {
    await db.putCardCacheEntry({
      id: 'lightning bolt',
      card: {
        name: 'Lightning Bolt',
        manaCost: '{R}',
        typeLine: 'Instant',
        oracleText: 'Deal 3.',
        edhrecRank: 5,
        image: 'https://img.example/bolt.jpg',
        priceEur: '1.00',
        priceUsd: '1.00',
      },
      fetchedAt: nowValue,
    });
    const { fn } = fetchStub();
    const card = await lookupCard('Lightning Bolt', { fetchImpl: fn, now: () => nowValue });
    expect(card?.name).toBe('Lightning Bolt');
    expect(fn).not.toHaveBeenCalled();
  });

  it('re-fetches when the IDB entry outlived the TTL and refreshes it', async () => {
    await db.putCardCacheEntry({
      id: 'counterspell',
      card: {
        name: 'Counterspell',
        manaCost: '{U}{U}',
        typeLine: 'Instant',
        oracleText: 'Old.',
        edhrecRank: 9,
        image: null,
        priceEur: null,
        priceUsd: null,
      },
      fetchedAt: nowValue - cardLookup.CARD_CACHE_TTL_MS - 1,
    });
    const { fn, calls } = fetchStub(
      response({ data: [scryfallCard('Counterspell')] }),
    );
    const card = await lookupCard('Counterspell', { fetchImpl: fn, now: () => nowValue });
    expect(card?.oracleText).toBe('Draw.');
    expect(calls).toHaveLength(1);
    // The refresh landed in the cache — a second lookup is a cache hit.
    const again = await lookupCard('Counterspell', {
      fetchImpl: fn,
      now: () => nowValue + 1000,
    });
    expect(again?.name).toBe('Counterspell');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('uses a fuzzy search hit only when the name really matches', async () => {
    // The search answers a DIFFERENT card ('Spark Shock' for 'Shock') —
    // the lookup must fall through to the exact endpoint (the old server
    // proxy's parity rule).
    const { fn, calls } = fetchStub(
      response({ data: [scryfallCard('Spark Shock', { oracle_text: 'Fuzzy.' })] }),
      response(scryfallCard('Shock')),
    );
    const card = await lookupCard('Shock', { fetchImpl: fn, now: () => nowValue });
    expect(card?.oracleText).toBe('Draw.'); // the exact hit, not the fuzzy one
    expect(calls).toHaveLength(2);
    expect(calls[1]).toContain('/cards/named?exact=');
  });

  it('accepts a fuzzy hit whose name matches case-insensitively', async () => {
    const { fn, calls } = fetchStub(
      response({ data: [scryfallCard('chain lightning')] }),
    );
    const card = await lookupCard('Chain Lightning', { fetchImpl: fn, now: () => nowValue });
    expect(card?.name).toBe('chain lightning');
    expect(calls).toHaveLength(1); // no exact call needed
  });

  it('falls back to the exact endpoint when the search 404s', async () => {
    const { fn, calls } = fetchStub(
      response({ object: 'not_found' }, { status: 404 }),
      response(scryfallCard('Dark ritual')),
    );
    const card = await lookupCard('Dark Ritual', { fetchImpl: fn, now: () => nowValue });
    expect(card?.name).toBe('Dark ritual');
    expect(calls).toHaveLength(2);
  });

  it('arms the backoff on a 429 and serves the stale entry meanwhile', async () => {
    await db.putCardCacheEntry({
      id: 'sol ring',
      card: {
        name: 'Sol Ring',
        manaCost: '{1}',
        typeLine: 'Artifact',
        oracleText: 'Stale but useful.',
        edhrecRank: 1,
        image: null,
        priceEur: null,
        priceUsd: null,
      },
      fetchedAt: nowValue - cardLookup.CARD_CACHE_TTL_MS - 1, // stale on purpose
    });
    const { fn } = fetchStub(response({}, { status: 429, headers: { 'retry-after': '120' } }));
    const opts = { fetchImpl: fn, now: () => nowValue };

    // The 429 arms a 120 s deadline; the stale entry still answers.
    expect((await lookupCard('Sol Ring', opts))?.oracleText).toBe('Stale but useful.');
    // Inside the backoff: no request goes out at all.
    nowValue += 60_000;
    expect((await lookupCard('Sol Ring', opts))?.oracleText).toBe('Stale but useful.');
    expect(fn).toHaveBeenCalledTimes(1);
    // After the deadline: a request goes out again (the stub has no
    // response queued — the search leg throws, falls through to the exact
    // leg, which throws too; never-reject catches both, the stale entry
    // wins).
    nowValue += 61_000;
    expect((await lookupCard('Sol Ring', opts))?.oracleText).toBe('Stale but useful.');
    expect(fn).toHaveBeenCalledTimes(3); // search + exact attempt
  });

  it('falls back to a 60 s backoff when the 429 carries no Retry-After', async () => {
    const { fn } = fetchStub(response({}, { status: 429 }));
    const opts = { fetchImpl: fn, now: () => nowValue };
    expect(await lookupCard('Black lotus', opts)).toBeNull();
    nowValue += 59_000;
    expect(await lookupCard('Black lotus', opts)).toBeNull();
    expect(fn).toHaveBeenCalledTimes(1); // still backing off
    nowValue += 2_000;
    // Deadline passed — requests go out; the stub's throws are caught
    // (never-reject contract: search leg, then the exact leg), nothing
    // is cached, so null wins.
    expect(await lookupCard('Black lotus', opts)).toBeNull();
    expect(fn).toHaveBeenCalledTimes(3); // search + exact attempt
  });

  it('writes successful lookups into the IDB cache', async () => {
    const { fn } = fetchStub(response({ data: [scryfallCard('Ancestral Vision')] }));
    const opts = { fetchImpl: fn, now: () => nowValue };
    expect((await lookupCard('Ancestral Vision', opts))?.name).toBe('Ancestral Vision');
    const entry = await db.getCardCacheEntry('ancestral vision');
    expect(entry?.card.name).toBe('Ancestral Vision');
    expect(entry?.fetchedAt).toBe(nowValue);
  });

  it('maps the Scryfall fields onto CardData (image preference, prices)', async () => {
    const { fn } = fetchStub(
      response({
        data: [
          scryfallCard('Force of Will', {
            edhrec_rank: 42,
            image_uris: { large: 'https://img.example/l.jpg', normal: 'https://img.example/n.jpg' },
            prices: { eur: '40.00', usd: '45.00', tix: '2' },
          }),
        ],
      }),
    );
    const card = await lookupCard('Force of Will', {
      fetchImpl: fn,
      now: () => nowValue,
    });
    expect(card).toEqual({
      name: 'Force of Will',
      manaCost: '{2}{R}',
      typeLine: 'Instant',
      oracleText: 'Draw.',
      edhrecRank: 42,
      image: 'https://img.example/n.jpg', // normal wins over large
      priceEur: '40.00',
      priceUsd: '45.00',
    });
  });

  it('maps a missing edhrec rank and prices to null', async () => {
    const { fn } = fetchStub(response({ data: [scryfallCard('Bare card')] }));
    const card = await lookupCard('Bare card', { fetchImpl: fn, now: () => nowValue });
    expect(card?.edhrecRank).toBeNull();
    expect(card?.priceEur).toBeNull();
    expect(card?.priceUsd).toBeNull();
    expect(card?.image).toBeNull();
  });

  it('maps the image preference chain: large beats art_crop, art_crop alone works', async () => {
    // normal > large is pinned by the Force of Will test; these pin the
    // two remaining legs (spec: image_uris.normal || large || art_crop).
    const { fn } = fetchStub(
      response({
        data: [
          scryfallCard('Birds of Paradise', {
            image_uris: { large: 'large.jpg', art_crop: 'crop.jpg' },
          }),
        ],
      }),
      response({
        data: [
          scryfallCard('Swords to Plowshares', { image_uris: { art_crop: 'crop2.jpg' } }),
        ],
      }),
    );
    const opts = { fetchImpl: fn, now: () => nowValue };
    expect((await lookupCard('Birds of Paradise', opts))?.image).toBe('large.jpg');
    expect((await lookupCard('Swords to Plowshares', opts))?.image).toBe('crop2.jpg');
  });

  it('falls through to the exact endpoint when the search body is malformed', async () => {
    // A search answer that cannot be parsed must not end the lookup —
    // the exact endpoint still gets its turn (old proxy-chain parity).
    const brokenSearch = {
      ok: true,
      status: 200,
      headers: { get: () => null },
      json: async () => {
        throw new SyntaxError('Unexpected token < in JSON');
      },
    } as unknown as Response;
    const { fn, calls } = fetchStub(
      brokenSearch,
      response(scryfallCard('Brainstorm')),
    );
    const card = await lookupCard('Brainstorm', { fetchImpl: fn, now: () => nowValue });
    expect(card?.name).toBe('Brainstorm');
    expect(calls).toHaveLength(2);
    expect(calls[1]).toContain('/cards/named?exact=');
  });

  it('keeps a good card when the cache write fails (quota/private mode)', async () => {
    // Persistence is best-effort: an IDB rejection must not discard a
    // successful Scryfall answer.
    vi.resetModules();
    vi.doMock('../../src/app/data/db', async (importOriginal) => {
      const orig = await importOriginal<typeof import('../../src/app/data/db')>();
      return {
        ...orig,
        putCardCacheEntry: () => Promise.reject(new Error('QuotaExceededError')),
      };
    });
    const fresh = await import('../../src/app/data/card-lookup');
    const { fn } = fetchStub(response({ data: [scryfallCard('Quota Card')] }));
    const card = await fresh.lookupCard('Quota Card', {
      fetchImpl: fn,
      now: () => nowValue,
    });
    expect(card?.name).toBe('Quota Card');
  });

  it('resolves to null when the network throws and nothing is cached', async () => {
    const fn = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    expect(
      await lookupCard('No network card', { fetchImpl: fn as unknown as typeof fetch, now: () => nowValue }),
    ).toBeNull();
  });

  it('resolves to null when the exact endpoint answers a nameless card', async () => {
    const { fn } = fetchStub(
      response({ object: 'not_found' }, { status: 404 }),
      response({ mana_cost: '{X}' }),
    );
    expect(await lookupCard('Nameless', { fetchImpl: fn, now: () => nowValue })).toBeNull();
  });
});