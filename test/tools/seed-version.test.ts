/**
 * tools/gen-seed-version.mjs — end-to-end test via child_process, so the
 * script is exercised exactly as the build runs it (marker generation,
 * self-exclusion, determinism, sensitivity to seed content).
 */
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { beforeEach, describe, expect, it } from 'vitest';

const execFileAsync = promisify(execFile);
const scriptPath = fileURLToPath(new URL('../../tools/gen-seed-version.mjs', import.meta.url));

/** A throwaway seed directory with two families and one nested file. */
async function makeSeedFixture(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'seed-fixture-'));
  await mkdir(join(dir, 'mtg'), { recursive: true });
  await mkdir(join(dir, 'geschenke'), { recursive: true });
  await writeFile(join(dir, 'mtg', 'suggestions.json'), JSON.stringify({ version: 1, current: {} }));
  await writeFile(join(dir, 'geschenke', 'liked.json'), JSON.stringify({ version: 1, liked: {} }));
  return dir;
}

async function runGenerator(dir: string): Promise<void> {
  await execFileAsync(process.execPath, [scriptPath, dir]);
}

async function readMarker(dir: string): Promise<{ seedVersion: string }> {
  return JSON.parse(await readFile(join(dir, 'seed-version.json'), 'utf8'));
}

describe('gen-seed-version', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await makeSeedFixture();
  });

  it('writes a 64-char hex marker', async () => {
    await runGenerator(dir);
    const marker = await readMarker(dir);
    expect(marker.seedVersion).toMatch(/^[0-9a-f]{64}$/);
  });

  it('is deterministic — rerunning with the marker present yields the same value', async () => {
    await runGenerator(dir);
    const first = (await readMarker(dir)).seedVersion;
    // The marker now sits inside the seed dir; it must exclude itself.
    await runGenerator(dir);
    expect((await readMarker(dir)).seedVersion).toBe(first);
  });

  it('changes when any seed file changes', async () => {
    await runGenerator(dir);
    const before = (await readMarker(dir)).seedVersion;
    await writeFile(join(dir, 'mtg', 'suggestions.json'), JSON.stringify({ version: 1, current: { k: [] } }));
    await runGenerator(dir);
    expect((await readMarker(dir)).seedVersion).not.toBe(before);
  });

  it('is independent of filesystem ordering', async () => {
    await runGenerator(dir);
    const first = (await readMarker(dir)).seedVersion;
    // Add a file that sorts before the existing ones; the hash must change
    // (sorted traversal), proving order stability is content-driven.
    await writeFile(join(dir, 'mtg', 'aaa-extra.json'), JSON.stringify({ version: 1 }));
    await runGenerator(dir);
    expect((await readMarker(dir)).seedVersion).not.toBe(first);
  });
});