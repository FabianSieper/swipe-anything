/**
 * Drift guard for the agent guide (D76d / R7 contract 4).
 *
 * The agent guide lives in ONE markdown source — `agent.md` at the repo
 * root. Two artifacts derive from it: the static /agent.md the server
 * hands out (an angular assets copy — byte-identical by construction)
 * and the generated TS constant the agent brief (R2b) embeds at
 * runtime. This test pins the three together:
 *
 *  1. the committed constant is byte-identical to the source (the
 *     generator runs before `ng build`; a stale constant fails here);
 *  2. the source teaches the CURRENT contract (4) — the generic item
 *     shape, and the forbidden family/feature/deck/given/meta fields;
 *     it must never promise the old family fields as payload fields;
 *  3. every JSON example in the source imports cleanly through the REAL
 *     parser: an example that stops validating would teach agents a
 *     broken payload, so it fails the suite, not the user.
 */

import { describe, it, expect } from 'vitest';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { AGENT_INSTRUCTIONS } from '../../src/app/data/agent-instructions';
import { PASTE_CONTRACT, parsePastePayload } from '../../src/app/data/paste-import';

/** Contract-3 relics contract 4 rejects (N11 — one code for all five). */
const FORBIDDEN_FIELDS = ['family', 'feature', 'deck', 'given', 'meta'];

/** The contract-4 item whitelist, as the guide's items table teaches it. */
const GENERIC_ITEM_FIELDS = ['name', 'id', 'description', 'image', 'tags', 'price'];

describe('agent guide drift guard (D76d)', () => {
  it('the generated constant is byte-identical to the markdown source', async () => {
    const source = await readFile(join(process.cwd(), 'agent.md'), 'utf8');
    expect(AGENT_INSTRUCTIONS).toBe(source);
  });

  it('the source teaches the current contract version', () => {
    expect(AGENT_INSTRUCTIONS).toContain(`"contract": ${PASTE_CONTRACT}`);
    // The version history names the current contract (M4) — the line may
    // wrap between the number and the marker, so pin the fragment.
    expect(AGENT_INSTRUCTIONS).toContain('(current) is the generic paste-in');
  });

  it('teaches the generic item shape — the exhaustive D86 whitelist', () => {
    for (const field of GENERIC_ITEM_FIELDS) {
      expect(AGENT_INSTRUCTIONS, `guide must teach \`${field}\``).toContain(`\`${field}\``);
    }
  });

  it('forbids the contract-3 family fields outright', () => {
    // N11: one rejection code for all five relics — the guide must say so
    // in one breath, or agents keep reaching for the old fields.
    expect(AGENT_INSTRUCTIONS).toContain(
      '`family`, `feature`, `deck`, `given` and `meta` are **forbidden**',
    );
  });

  it('never promises the old family fields as payload fields', () => {
    // The words may appear (the forbidden-fields sentence, the version
    // history) — but no JSON example may carry them, or the guide would
    // teach a payload the parser rejects with 'forbidden-fields'.
    const blocks = AGENT_INSTRUCTIONS.match(/```json\n([\s\S]*?)```/g) ?? [];
    expect(blocks.length).toBeGreaterThanOrEqual(2);
    for (const block of blocks) {
      const json = block.replace(/^```json\n/, '').replace(/```$/, '');
      const payload = JSON.parse(json) as Record<string, unknown>;
      for (const field of FORBIDDEN_FIELDS) {
        expect(payload, `${field} in example: ${json.slice(0, 120)}`).not.toHaveProperty(field);
      }
    }
  });

  it('every JSON example in the source imports cleanly', () => {
    const blocks = AGENT_INSTRUCTIONS.match(/```json\n([\s\S]*?)```/g) ?? [];

    for (const block of blocks) {
      const json = block.replace(/^```json\n/, '').replace(/```$/, '');
      const result = parsePastePayload(json);
      expect(result.ok, `example failed: ${json.slice(0, 120)}`).toBe(true);
      if (result.ok) {
        // The example must actually plan something (no accidental no-ops).
        expect(result.plan.items.length, json.slice(0, 120)).toBeGreaterThan(0);
      }
    }
  });
});