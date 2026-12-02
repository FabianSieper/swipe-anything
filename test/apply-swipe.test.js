const { test, describe } = require("node:test");
const assert = require("node:assert/strict");

const { MODES } = require("../logic.js");

const applySwipe = MODES.mtg.applySwipe;

describe("applySwipe", () => {
  test("adds a nope-swiped card to the block-list only", () => {
    const state = { version: 1, suggested: ["Sol Ring"], liked: [] };
    const next = applySwipe(state, "Bloodghast", "nope");
    assert.deepEqual(next.suggested, ["Sol Ring", "Bloodghast"]);
    assert.deepEqual(next.liked, []);
  });

  test("adds a like-swiped card to the block-list and the liked list", () => {
    const state = { version: 1, suggested: ["Sol Ring"], liked: [] };
    const next = applySwipe(state, "Bloodghast", "like");
    assert.deepEqual(next.suggested, ["Sol Ring", "Bloodghast"]);
    assert.deepEqual(next.liked, ["Bloodghast"]);
  });

  test("does not duplicate a card already in the block-list", () => {
    const state = { version: 1, suggested: ["Sol Ring"], liked: ["Sol Ring"] };
    const next = applySwipe(state, "Sol Ring", "nope");
    assert.deepEqual(next.suggested, ["Sol Ring"]);
    assert.deepEqual(next.liked, ["Sol Ring"]);
  });

  test("does not duplicate a card in the liked list", () => {
    const state = { version: 1, suggested: ["Sol Ring"], liked: ["Sol Ring"] };
    const next = applySwipe(state, "Sol Ring", "like");
    assert.deepEqual(next.suggested, ["Sol Ring"]);
    assert.deepEqual(next.liked, ["Sol Ring"]);
  });

  test("keeps the version and handles a missing state", () => {
    const next = applySwipe(null, "Sol Ring", "like");
    assert.equal(next.version, 1);
    assert.deepEqual(next.suggested, ["Sol Ring"]);
    assert.deepEqual(next.liked, ["Sol Ring"]);
  });

  test("does not mutate the original state", () => {
    const state = { version: 1, suggested: ["Sol Ring"], liked: ["Sol Ring"] };
    applySwipe(state, "Bloodghast", "like");
    assert.deepEqual(state.suggested, ["Sol Ring"]);
    assert.deepEqual(state.liked, ["Sol Ring"]);
  });
});

describe("applySwipe — exact-case dedup (MTG)", () => {
  test("a case-different card is added, not deduped", () => {
    const state = { version: 1, suggested: ["Sol Ring"], liked: [] };
    const next = applySwipe(state, "sol ring", "nope");
    assert.deepEqual(next.suggested, ["Sol Ring", "sol ring"]);
  });

  test("the liked list also dedups case-sensitively", () => {
    const state = { version: 1, suggested: [], liked: ["Sol Ring"] };
    const next = applySwipe(state, "sol ring", "like");
    assert.deepEqual(next.liked, ["Sol Ring", "sol ring"]);
  });
});
