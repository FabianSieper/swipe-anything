#!/usr/bin/env node
/**
 * Seed version marker generator (build step, runs before `ng build`).
 *
 * The app re-imports the seed pools whenever the marker differs from the
 * one stored in IndexedDB, so seed updates reach existing browser
 * databases instead of being swallowed by the "already seeded" check.
 * The marker is a SHA-256 over every seed JSON file (sorted relative
 * paths + contents); it excludes itself, so writing it never changes the
 * value it reports.
 *
 * Output: <seed-dir>/seed-version.json — a build artifact, gitignored.
 * Usage: node tools/gen-seed-version.mjs [seed-dir]  (default: data/seed)
 */
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const MARKER_NAME = 'seed-version.json';

/**
 * Collects every .json file under `dir` recursively, as absolute paths,
 * sorted so the hash does not depend on filesystem order.
 */
export async function listSeedFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const found = [];
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...(await listSeedFiles(path)));
    } else if (entry.name.endsWith('.json')) {
      found.push(path);
    }
  }
  return found.sort();
}

/**
 * Computes the seed version: SHA-256 hex over "relpath\0content\0" of
 * every seed file except the marker itself (deterministic for identical
 * content, changes as soon as any seed file changes).
 */
export async function computeSeedVersion(dir) {
  const files = await listSeedFiles(dir);
  const hash = createHash('sha256');
  for (const file of files) {
    if (relative(dir, file) === MARKER_NAME) continue;
    hash.update(relative(dir, file));
    hash.update('\0');
    hash.update(await readFile(file));
    hash.update('\0');
  }
  return hash.digest('hex');
}

/** Writes <dir>/seed-version.json and returns the marker value. */
export async function writeSeedVersionMarker(dir) {
  const seedVersion = await computeSeedVersion(dir);
  await writeFile(join(dir, MARKER_NAME), `${JSON.stringify({ seedVersion }, null, 2)}\n`);
  return seedVersion;
}

const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (invokedDirectly) {
  const seedDir = process.argv[2] ?? 'data/seed';
  const seedVersion = await writeSeedVersionMarker(seedDir);
  console.log(`seed-version: ${seedVersion.slice(0, 12)}… (${seedDir})`);
}