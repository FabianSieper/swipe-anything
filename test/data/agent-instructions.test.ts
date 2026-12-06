/**
 * Drift guard for the agent guide (D76d / design §3.3).
 *
 * The agent guide lives in ONE markdown source — `agent.md` at the repo
 * root. Two artifacts derive from it: the static /agent.md the server
 * hands out (an angular assets copy — byte-identical by construction)
 * and the generated TS constant the Agenten-Brief (R2b) embeds at
 * runtime. This test pins the three together:
 *
 *  1. the committed constant is byte-identical to the source (the
 *     generator runs before `ng build`; a stale constant fails here);
 *  2. the source teaches the CURRENT contract version;
 *  3. every JSON example in the source imports cleanly through the REAL
 *     validator (reviewer-1-F4): an example that stops validating would
 *     teach agents a broken payload, so it fails the suite, not the user.
 */

import { describe, it, expect } from 'vitest';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { AGENT_INSTRUCTIONS } from '../../src/app/data/agent-instructions';
import { PASTE_CONTRACT, parsePastePayload } from '../../src/app/data/paste-import';
import { mtgAdapter } from '../../src/app/data/mtg-adapter';
import { geschenkeAdapter } from '../../src/app/data/geschenke-adapter';
import type { ModeAdapter } from '../../src/app/data/adapter';

/** The registered families — the same ids the adapter registry serves. */
const ADAPTERS: Record<string, ModeAdapter> = {
  mtg: mtgAdapter,
  geschenke: geschenkeAdapter,
};

const resolveAdapter = (family: string): ModeAdapter | null =>
  // hasOwn-safe, mirroring the service contract (a `__proto__` family
  // must not resolve through the prototype chain).
  Object.hasOwn(ADAPTERS, family) ? ADAPTERS[family] : null;

describe('agent guide drift guard (D76d)', () => {
  it('the generated constant is byte-identical to the markdown source', async () => {
    const source = await readFile(join(process.cwd(), 'agent.md'), 'utf8');
    expect(AGENT_INSTRUCTIONS).toBe(source);
  });

  it('the source teaches the current contract version', () => {
    expect(AGENT_INSTRUCTIONS).toContain(`"contract": ${PASTE_CONTRACT}`);
    // The version history names the current contract (M4).
    expect(AGENT_INSTRUCTIONS).toContain('contract 3 (current)');
  });

  it('every JSON example in the source imports cleanly', () => {
    const blocks = AGENT_INSTRUCTIONS.match(/```json\n([\s\S]*?)```/g) ?? [];
    // The guide carries one generic payload + one example per family.
    expect(blocks.length).toBeGreaterThanOrEqual(3);

    for (const block of blocks) {
      const json = block.replace(/^```json\n/, '').replace(/```$/, '');
      const result = parsePastePayload(json, resolveAdapter);
      expect(result.ok, `example failed: ${json.slice(0, 120)}`).toBe(true);
      if (result.ok) {
        // The example must actually plan something (no accidental no-ops).
        expect(result.plan.items.length, json.slice(0, 120)).toBeGreaterThan(0);
      }
    }
  });
});
