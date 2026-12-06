#!/usr/bin/env node
/**
 * Agent guide generator (build step, runs before `ng build`).
 *
 * The agent guide lives in ONE markdown source: `agent.md` at the repo
 * root — the same file the static server hands out as /agent.md (the
 * angular assets step copies it into dist/). The Agenten-Brief (R2b)
 * embeds the full text at runtime, but Angular 19 has no `?raw`
 * imports, so this script renders the source into a TypeScript
 * constant:
 *
 *   agent.md  ->  src/app/data/agent-instructions.ts  (AGENT_INSTRUCTIONS)
 *
 * The output is deterministic (same source -> same bytes) and is
 * COMMITTED so typecheck and tests see it on a fresh clone;
 * test/data/agent-instructions.test.ts pins source and constant
 * together (drift guard, D76d).
 *
 * Usage: node tools/gen-agent-instructions.mjs
 */
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_PATH = join(root, 'agent.md');
const TARGET_PATH = join(root, 'src', 'app', 'data', 'agent-instructions.ts');

/**
 * Escapes text for embedding inside a template literal. The order
 * matters: backslashes first, so the backtick/`${` escapes introduced
 * afterwards are not re-escaped. The inverse (what the JS engine does
 * when reading the literal) is exact, so the constant round-trips the
 * source byte for byte.
 */
export function escapeTemplateLiteral(text) {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/`/g, '\\`')
    .replace(/\$\{/g, '\\${');
}

const source = await readFile(SOURCE_PATH, 'utf8');

const file = `/**
 * GENERATED FILE — do not edit by hand.
 *
 * Source: agent.md at the repo root (the same file served as /agent.md).
 * Regenerate: node tools/gen-agent-instructions.mjs (runs before ng build).
 *
 * The full agent guide, embedded for the Agenten-Brief (R2b): the brief
 * carries the current swipe state plus these instructions, so an agent
 * that receives the brief needs neither this file nor the app.
 */
export const AGENT_INSTRUCTIONS = \`${escapeTemplateLiteral(source)}\`;
`;

await writeFile(TARGET_PATH, file, 'utf8');
console.log(
  `agent-instructions.ts regenerated from agent.md (${Buffer.byteLength(source)} bytes)`,
);
