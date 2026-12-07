/**
 * Scryfall card lookup — direct from the browser (R5).
 *
 * The server is purely static from R5 on, so the app talks to the
 * Scryfall API itself (CORS is enabled there). The lookup keeps the
 * parity of the old server proxy and adds the durability a direct
 * browser client needs:
 *
 * - **Lookup parity (fuzzy → exact):** a search (`lang:en <name>`) is
 *   tried first and accepted ONLY when the hit really is the requested
 *   card (case-insensitive name equality); otherwise the exact
 *   `/cards/named` endpoint answers. This is the server proxy's old
 *   behaviour, moved to the client.
 * - **IDB cache (24 h TTL):** every successful lookup lands in the
 *   `cardCache` store (db.ts); a fresh entry answers without any
 *   network. Stale entries still answer while the app is rate-limited
 *   (something beats nothing) but are refreshed on the next fetch.
 * - **429 / Retry-After backoff:** a rate-limit response arms a
 *   module-level deadline; while it holds, no request goes out (stale
 *   cache wins). The deadline survives failed attempts on purpose — a
 *   rate limit is about the client, not the card.
 *
 * `fetchImpl`/`now` are injectable for the unit tests; production code
 * uses the global fetch and the wall clock.
 */
import type { CardData } from '../core/model/item';
import { normalizeName } from '../core/names';
import { getCardCacheEntry, putCardCacheEntry } from './db';

/** Cache freshness window — a lookup older than this is re-fetched. */
export const CARD_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

/** Fallback backoff when a 429 carries no usable Retry-After. */
const DEFAULT_BACKOFF_MS = 60_000;

const SCRYFALL_BASE = 'https://api.scryfall.com';

/**
 * The rate-limit deadline (epoch ms). Module state on purpose: one
 * backoff covers every card lookup on the page.
 */
let backoffUntil = 0;

export interface CardLookupDeps {
  /** Injectable fetch (unit tests); defaults to the global fetch. */
  fetchImpl?: typeof fetch;
  /** Injectable clock (unit tests); defaults to Date.now. */
  now?: () => number;
}

/**
 * Looks one card up: fresh IDB cache → backoff check → Scryfall search
 * (exact-name hit only) → exact endpoint. Never rejects — every failure
 * shape resolves to null (or to the stale cache entry when one exists).
 * On success the entry is written to the IDB cache and returned.
 */
export async function lookupCard(
  name: string,
  deps: CardLookupDeps = {},
): Promise<CardData | null> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const now = deps.now ?? Date.now;
  const key = normalizeName(name);

  // 1. The IDB cache — a fresh entry answers without any network.
  const hit = await getCardCacheEntry(key);
  if (hit && now() - hit.fetchedAt <= CARD_CACHE_TTL_MS) return hit.card;

  // 2. Rate-limit backoff — no request goes out while it holds; a stale
  //    entry still beats nothing.
  if (now() < backoffUntil) return hit?.card ?? null;

  try {
    // 3a. Fuzzy search — accept only a real exact-name hit. A failure of
    // the search leg (network, malformed JSON) falls through to the exact
    // endpoint — the old proxy chain behaved the same (proxy error →
    // client fallback to the exact call).
    try {
      const searchRes = await fetchImpl(
        `${SCRYFALL_BASE}/cards/search?q=${encodeURIComponent('lang:en ' + name)}`,
      );
      if (searchRes.status === 429) {
        armBackoff(searchRes, now);
        return hit?.card ?? null;
      }
      if (searchRes.ok) {
        const data = await searchRes.json();
        const found = data?.data?.[0];
        // Parity rule (old server proxy): the search hit counts only when
        // it really is the requested card — normalizeName is the shared
        // comparable-name form (core/names.ts), same key as the cache.
        if (found && normalizeName(String(found.name || '')) === key) {
          return await cacheAndReturn(key, found, now);
        }
      }
    } catch {
      // Search leg failed — the exact endpoint still gets its turn.
    }

    // 3b. Exact lookup.
    const exactRes = await fetchImpl(
      `${SCRYFALL_BASE}/cards/named?exact=${encodeURIComponent(name)}`,
    );
    if (exactRes.status === 429) {
      armBackoff(exactRes, now);
      return hit?.card ?? null;
    }
    if (!exactRes.ok) return hit?.card ?? null;
    return await cacheAndReturn(key, await exactRes.json(), now);
  } catch {
    // Network error / bad JSON / whatever — the stale entry (if any) wins.
    return hit?.card ?? null;
  }
}

/** Persists a successful lookup (IDB cache) and maps it to CardData. */
async function cacheAndReturn(
  key: string,
  scryfallCard: unknown,
  now: () => number,
): Promise<CardData | null> {
  const card = mapScryfallCard(scryfallCard);
  if (!card) return null;
  try {
    await putCardCacheEntry({ id: key, card, fetchedAt: now() });
  } catch {
    // Persistence is best-effort: a quota error or a private-mode IDB
    // must not discard a good lookup (the old proxy returned the card
    // regardless of its cache write).
  }
  return card;
}

/**
 * Arms the backoff deadline from a 429 response. Scryfall's Retry-After
 * is a delta in seconds; an unreadable value falls back to a minute.
 */
function armBackoff(res: Response, now: () => number): void {
  const retryAfter = Number(res.headers.get('Retry-After'));
  const ms = Number.isFinite(retryAfter) && retryAfter > 0
    ? retryAfter * 1000
    : DEFAULT_BACKOFF_MS;
  backoffUntil = now() + ms;
}

/** A Scryfall card object as the API answers it (search hits and /named). */
interface ScryfallCardJson {
  name?: string;
  mana_cost?: string;
  type_line?: string;
  oracle_text?: string;
  edhrec_rank?: number;
  image_uris?: { normal?: string; large?: string; art_crop?: string };
  prices?: { eur?: string; usd?: string };
}

/** Maps a Scryfall card object onto the app's CardData (old proxy shape). */
function mapScryfallCard(card: unknown): CardData | null {
  if (!card || typeof card !== 'object') return null;
  const c = card as ScryfallCardJson;
  if (!c.name) return null;
  const uris = c.image_uris ?? {};
  const prices = c.prices ?? {};
  return {
    name: String(c.name),
    manaCost: c.mana_cost || '',
    typeLine: c.type_line || '',
    oracleText: c.oracle_text || '',
    edhrecRank: typeof c.edhrec_rank === 'number' ? c.edhrec_rank : null,
    image: uris.normal || uris.large || uris.art_crop || null,
    priceEur: prices.eur || null,
    priceUsd: prices.usd || null,
  };
}