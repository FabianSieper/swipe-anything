/**
 * Paste import — contract 4 (R7, D86–D91), the app's only insert path.
 *
 * An agent hands the user a JSON payload; the user pastes it into the app.
 * This module is the PURE core of that path: tolerant extraction of the
 * payload from whatever prose/fences surround it, contract-4 validation in
 * the fatal-path order (design §2.3), per-item normalization through the
 * generic whitelist (D86), first-wins dedup inside the payload, and the
 * append-only merge against an existing key (D46 — dedup scope is
 * current[key] only; suggested/liked stay untouched).
 *
 * Contract 4 dropped the family/feature fields: ONE generic item model for
 * everything (D86). Payloads carrying family/feature/deck/given/meta are
 * rejected with the single `forbidden-fields` code (N11 — one code path
 * for all five; the old feature-validation path is gone with the feature).
 *
 * Nothing here touches IndexedDB or signals — the data service runs the
 * read/commit/see sequence around these functions (design §2.5).
 */

import type { SwipeItem } from '../core/model/item';
import { itemIdentity } from '../core/names';
import { genericAdapter } from './adapter';
import type { SectionWrite } from './db';

/** The contract version this build accepts (4 = generic paste, R7). */
export const PASTE_CONTRACT = 4;

/**
 * Paste size caps (D76a) — safety valves, not product limits. The byte cap
 * is checked on the RAW text BEFORE any parsing (a huge paste must never
 * reach JSON.parse); item overflow is truncated and counted as skipped.
 */
export const MAX_PASTE_BYTES = 1_000_000;
export const MAX_PASTE_ITEMS = 500;
/** Single image URL cap (D58/D76a). */
export const MAX_IMAGE_URL_BYTES = 2048;
/** Max tags per item (D86). */
export const MAX_IMPORT_TAGS = 5;

/**
 * Payload fields rejected on the paste path (N11 — ONE code for all five):
 * the agent WRITES suggestions only. family/feature are contract-3 relics
 * the generic model does not have; deck/given are human-protected (D60);
 * meta (budget/occasion) is privacy-protected and stays out of both
 * directions (D75 — groupContext is the ONLY description channel).
 */
const FORBIDDEN_FIELDS = ['family', 'feature', 'deck', 'given', 'meta'] as const;

/**
 * Key names that would hit the prototype chain through plain map lookups
 * (W3/D51). `Object.hasOwn` guards the record reads; this denies the keys
 * outright — a payload key of `__proto__` is a malformed payload, not data.
 */
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'toString', 'prototype']);

/**
 * Stable, locale-neutral error codes — the paste UI maps them to strings.
 * 'busy' is raised by the service, not by the parser. The 'feature' code
 * is gone with the feature field (N11).
 */
export type PasteImportErrorCode =
  | 'busy'
  | 'too-large'
  | 'invalid-json'
  | 'invalid-payload'
  | 'forbidden-fields'
  | 'storage-failed';

/**
 * The validated import intent: everything the service needs to read, merge
 * and commit — no I/O happened yet.
 */
export interface PasteImportPlan {
  /** Normalized group key (trimmed, no trailing slash). */
  key: string;
  /** Normalized items, deduped within the payload, capped at MAX_PASTE_ITEMS. */
  items: SwipeItem[];
  /** Items dropped during normalization or payload-internal dedup. */
  skipped: number;
  /**
   * Group description from the paste (D75). null = the paste did not set
   * one — the service must then PRESERVE the existing description.
   */
  groupContext: string | null;
  /**
   * Key-registration templates for a new key (adapter contract); empty
   * when the payload carries no items (M1: an empty import never creates
   * a key — it would be invisible in the picker).
   */
  registration: SectionWrite<unknown>[];
}

export type PasteImportParseResult =
  | { ok: true; plan: PasteImportPlan }
  | { ok: false; error: PasteImportErrorCode };

/**
 * Extracts the first parseable JSON object from pasted text. Agents copy
 * payloads out of chat prose and code fences, so the raw paste may carry
 * markdown fences, sentences and even several blocks around the real
 * payload (challenge #4). Strategy: find the first `{`, scan an
 * escape-aware balanced block (braces/quotes inside strings must not
 * confuse the counter), JSON.parse it; on any failure keep looking from
 * the next `{`.
 *
 * Work-bounded (review W4): every restart re-scans from the next `{`, so
 * without a budget an adversarial brace-heavy paste (within the byte cap)
 * would be O(n²) and freeze the tab. The budget only bites pathological
 * input — realistic pastes parse within a couple of scans — and exhausting
 * it yields null (invalid-json), never a hang.
 */
export function extractJsonBlock(text: string): string | null {
  let budget = 4 * (text.length + 1);
  let start = text.indexOf('{');
  while (start !== -1 && budget > 0) {
    const scanned = scanBalancedObject(text, start);
    budget -= scanned.scanned;
    if (scanned.block != null) return scanned.block;
    start = text.indexOf('{', start + 1);
  }
  return null;
}

/**
 * Scans from `start` (a `{`) to the matching `}`, string- and escape-
 * aware. Returns the block text only when it parses as JSON — a balanced
 * brace count alone is not enough (trailing commas and the like must not
 * pass) — plus the number of characters consumed (for the work budget).
 * block is null when unbalanced or unparsable.
 */
function scanBalancedObject(
  text: string,
  start: number,
): { block: string | null; scanned: number } {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        const candidate = text.slice(start, i + 1);
        try {
          JSON.parse(candidate);
          return { block: candidate, scanned: i - start + 1 };
        } catch {
          return { block: null, scanned: i - start + 1 };
        }
      }
    }
  }
  return { block: null, scanned: text.length - start };
}

/**
 * Image-URL acceptance (D58/D76c): http(s) only, byte-capped. Browsers
 * BLOCK mixed-content images (https page + http image) with no warning UI,
 * so http: URLs are accepted through to the onerror-medallion fallback
 * rather than rejected here — but scripts/data/file URLs never pass.
 */
export function isAcceptableImageUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const url = value.trim();
  if (!url) return false;
  if (!/^https?:\/\//i.test(url)) return false;
  return new TextEncoder().encode(url).length <= MAX_IMAGE_URL_BYTES;
}

/**
 * Normalizes ONE raw item from a pasted payload into a SwipeItem, or null
 * when the item is unusable (the caller counts it as skipped).
 *
 * D86 rules: the item is an object; `name` is REQUIRED (the display text —
 * an item without one has nothing to show and no identity to dedup by).
 * The field whitelist (id/name/description/image/tags/price) is exhaustive:
 * unknown fields never reach the model, strings are trimmed, the image must
 * be an acceptable http(s) URL, tags are capped at MAX_IMPORT_TAGS.
 */
export function normalizeImportItem(raw: unknown): SwipeItem | null {
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const name = typeof obj['name'] === 'string' ? (obj['name'] as string).trim() : '';
  if (!name) return null;

  const item: SwipeItem = { name };

  const id = typeof obj['id'] === 'string' ? (obj['id'] as string).trim() : '';
  if (id) item.id = id;

  const description =
    typeof obj['description'] === 'string' ? (obj['description'] as string).trim() : '';
  if (description) item.description = description;

  // image: http(s) URL only, byte-capped (D58/D76c) — anything else
  // (javascript:, data:, oversized) drops the FIELD, not the item.
  if (isAcceptableImageUrl(obj['image'])) item.image = (obj['image'] as string).trim();

  // tags: strings, trimmed, empties removed, capped at MAX_IMPORT_TAGS.
  if (Array.isArray(obj['tags'])) {
    const tags = (obj['tags'] as unknown[])
      .map((t) => String(t).trim())
      .filter(Boolean)
      .slice(0, MAX_IMPORT_TAGS);
    if (tags.length) item.tags = tags;
  }

  // price: own display field (kept as the agent wrote it).
  const price = typeof obj['price'] === 'string' ? (obj['price'] as string).trim() : '';
  if (price) item.price = price;

  return item;
}

/**
 * The dedup key of an item — the import's identity contract (D86): the
 * item identity (id with name fallback, trim-and-lowercase). Used against
 * the existing current[key] list only (D46): suggested/liked stay out of
 * the import's dedup scope.
 */
export function importDedupKey(item: SwipeItem): string {
  return itemIdentity(item);
}

/**
 * Parses and validates a raw paste against contract 4, in the fatal-path
 * order: byte cap (before parse) → tolerant extraction → plain object →
 * contract version → forbidden fields → safe key → items array →
 * per-item normalization with first-wins dedup. Any fatal step returns an
 * error code and leaves everything untouched; item-level problems drop the
 * single item (counted as skipped), never the payload.
 *
 * @param text - the raw pasted text (fences/prose around the JSON allowed).
 */
export function parsePastePayload(text: string): PasteImportParseResult {
  // BOM (Word/Excel copy artefact) — strip before the cap check and parse.
  const body = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;

  // 1. Byte cap BEFORE any parsing (D76a).
  if (new TextEncoder().encode(body).length > MAX_PASTE_BYTES) {
    return { ok: false, error: 'too-large' };
  }

  // 2. Tolerant extraction + parse (W4).
  let raw: unknown;
  const block = extractJsonBlock(body);
  if (block != null) {
    try {
      // The extractor only returns blocks it already parsed successfully,
      // so this cannot fail in practice — the catch is defensive.
      raw = JSON.parse(block);
    } catch {
      return { ok: false, error: 'invalid-json' };
    }
  } else {
    // No balanced object block found. The body itself may still be valid
    // JSON that simply is not an object (array/scalar) — that is a shape
    // error (invalid-payload), not a parse error.
    try {
      raw = JSON.parse(body);
    } catch {
      return { ok: false, error: 'invalid-json' };
    }
  }

  // 3. The payload must be a plain object (not array/null/falsy).
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'invalid-payload' };
  }
  const payload = raw as Record<string, unknown>;

  // 4. Contract version — unknown versions mean the agent follows a stale
  // guide; the documented remedy is re-fetching /agent.md.
  if (payload['contract'] !== PASTE_CONTRACT) {
    return { ok: false, error: 'invalid-payload' };
  }

  // 5. Forbidden fields (N11): family/feature are contract-3 relics,
  // deck/given are human-protected (D60), meta is privacy-protected (D75)
  // — ONE rejection code for all five. A blind-pasted chat JSON must never
  // smuggle protected data in.
  for (const field of FORBIDDEN_FIELDS) {
    if (Object.hasOwn(payload, field)) {
      return { ok: false, error: 'forbidden-fields' };
    }
  }

  // 6. Key: non-empty after trim, trailing slashes stripped, no
  // prototype-chain names (W3/D51). Trailing slashes are stripped on the
  // payload side only — every current writer stores keys without them, so
  // both sides meet; a future writer storing slash-terminated keys would
  // create duplicate records (the picker strips for display only).
  const rawKey = typeof payload['key'] === 'string' ? (payload['key'] as string).trim() : '';
  const key = rawKey.replace(/\/+$/, '');
  if (!key || FORBIDDEN_KEYS.has(key)) {
    return { ok: false, error: 'invalid-payload' };
  }

  // 7. items must be an array — an empty one is legal (no-op import).
  if (!Array.isArray(payload['items'])) {
    return { ok: false, error: 'invalid-payload' };
  }

  // Item normalization + payload-internal dedup (first-wins). Overflow
  // beyond MAX_PASTE_ITEMS is counted as skipped, not fatal (D76a).
  const seen = new Set<string>();
  const items: SwipeItem[] = [];
  let skipped = 0;
  for (const entry of payload['items'] as unknown[]) {
    if (items.length >= MAX_PASTE_ITEMS) {
      skipped++;
      continue;
    }
    const item = normalizeImportItem(entry);
    if (!item) {
      skipped++;
      continue;
    }
    const dedupKey = importDedupKey(item);
    if (!dedupKey || seen.has(dedupKey)) {
      skipped++;
      continue;
    }
    seen.add(dedupKey);
    items.push(item);
  }

  // groupContext (D75): a non-empty string sets it; anything else (missing,
  // empty, wrong type) means "absent" — the service preserves the existing.
  const rawContext = payload['groupContext'];
  const groupContext =
    typeof rawContext === 'string' && rawContext.trim() ? rawContext.trim() : null;

  return {
    ok: true,
    plan: {
      key,
      items,
      skipped,
      groupContext,
      // M1: registration only for a payload that actually carries items.
      registration: items.length ? genericAdapter.importRegistration(key) : [],
    },
  };
}

/**
 * Append-only merge against an existing key's list (D46): the existing
 * order is kept, incoming items append when their dedup key is new. The
 * dedup scope is this list ONLY — suggested/liked are deliberately outside
 * the import's identity contract (D46), and the payload-internal dedup
 * already ran in parsePastePayload.
 *
 * @returns the merged list (existing + new) and how many incoming items
 * collided with existing keys (skipped).
 */
export function mergeImportedItems(
  existing: SwipeItem[],
  incoming: SwipeItem[],
  dedupKey: (item: SwipeItem) => string,
): { merged: SwipeItem[]; skipped: number } {
  const seen = new Set<string>();
  for (const item of existing) {
    const key = dedupKey(item);
    if (key) seen.add(key);
  }
  const merged = existing.slice();
  let skipped = 0;
  for (const item of incoming) {
    const key = dedupKey(item);
    if (!key || seen.has(key)) {
      skipped++;
      continue;
    }
    seen.add(key);
    merged.push(item);
  }
  return { merged, skipped };
}
