const { test, describe } = require("node:test");
const assert = require("node:assert/strict");

const { buildPool } = require("../logic.js");

const candidates = [
  { name: "Sol Ring", manaCost: "{1}{G}" },
  { name: "Bloodghast", manaCost: "{2}{B}{B}" },
  { name: "Nethroi, Apex of Death", manaCost: "{2}{W}{B}{G}" },
  { name: "Command Tower", manaCost: "" },
];

describe("buildPool", () => {
  test("keeps cards that are in no exclusion set", () => {
    const pool = buildPool(candidates, {});
    assert.deepEqual(pool.map((c) => c.name), [
      "Sol Ring",
      "Bloodghast",
      "Nethroi, Apex of Death",
      "Command Tower",
    ]);
  });

  test("excludes deck cards", () => {
    const pool = buildPool(candidates, { deck: ["Nethroi, Apex of Death"] });
    assert.deepEqual(pool.map((c) => c.name), ["Sol Ring", "Bloodghast", "Command Tower"]);
  });

  test("excludes already-suggested cards (seed + seen, merged by the caller)", () => {
    const pool = buildPool(candidates, { suggested: ["Sol Ring", "Bloodghast"] });
    assert.deepEqual(pool.map((c) => c.name), ["Nethroi, Apex of Death", "Command Tower"]);
  });

  test("exclusions match case-insensitively and trim whitespace", () => {
    const pool = buildPool(candidates, { deck: ["  sol ring  "] });
    assert.deepEqual(pool.map((c) => c.name), ["Bloodghast", "Nethroi, Apex of Death", "Command Tower"]);
  });

  test("returns an empty array when every candidate is excluded", () => {
    const pool = buildPool(candidates, {
      deck: ["Nethroi, Apex of Death", "Command Tower"],
      suggested: ["Sol Ring", "Bloodghast"],
    });
    assert.deepEqual(pool, []);
  });
});

describe("buildPool — generic exclusion sets", () => {
  test("excludes gifts via a given set", () => {
    const given = [{ name: "Sol Ring" }];
    const pool = buildPool(candidates, { given: given });
    assert.deepEqual(pool.map((c) => c.name), ["Bloodghast", "Nethroi, Apex of Death", "Command Tower"]);
  });

  test("exclusions accept plain strings and objects", () => {
    const pool = buildPool(candidates, { deck: ["Sol Ring", { name: "Bloodghast" }] });
    assert.deepEqual(pool.map((c) => c.name), ["Nethroi, Apex of Death", "Command Tower"]);
  });
});
