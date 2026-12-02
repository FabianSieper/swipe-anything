const { test, describe } = require("node:test");
const assert = require("node:assert/strict");

const { MODES, itemName, normalizeKey } = require("../logic.js");

const geschenke = MODES.geschenke;

describe("itemName (shared)", () => {
  test("reads the name from an object or a plain string", () => {
    assert.equal(itemName({ name: "Kochbuch" }), "Kochbuch");
    assert.equal(itemName("Kochbuch"), "Kochbuch");
    assert.equal(itemName(null), "");
  });
});

describe("normalizeKey (shared)", () => {
  test("trims and strips trailing slashes", () => {
    assert.equal(normalizeKey("  franzi/  "), "franzi");
  });

  test("returns null for empty input", () => {
    assert.equal(normalizeKey(""), null);
    assert.equal(normalizeKey(null), null);
    assert.equal(normalizeKey("   "), null);
  });
});

describe("normalizeItem", () => {
  test("trims and keeps the description when present", () => {
    const gift = geschenke.normalizeItem({ name: "  Herbststrauß  ", description: "  Bunter Strauß " });
    assert.deepEqual(gift, { name: "Herbststrauß", description: "Bunter Strauß" });
  });

  test("drops the description when empty", () => {
    const gift = geschenke.normalizeItem({ name: "Kochbuch", description: "   " });
    assert.deepEqual(gift, { name: "Kochbuch" });
  });

  test("accepts a plain string", () => {
    assert.deepEqual(geschenke.normalizeItem("Kochbuch"), { name: "Kochbuch" });
  });

  test("returns null when no name is present", () => {
    assert.equal(geschenke.normalizeItem({}), null);
    assert.equal(geschenke.normalizeItem("   "), null);
    assert.equal(geschenke.normalizeItem(null), null);
  });
});

describe("normalizeItems", () => {
  test("dedupes case-insensitively and keeps the first occurrence", () => {
    const out = geschenke.normalizeItems([
      { name: "Kochbuch", description: "A" },
      { name: "kochbuch", description: "B" },
      "Garten-Set",
    ]);
    assert.deepEqual(out.map((g) => g.name), ["Kochbuch", "Garten-Set"]);
    assert.deepEqual(out[0], { name: "Kochbuch", description: "A" });
  });

  test("drops entries without a name", () => {
    const out = geschenke.normalizeItems([{ name: "" }, "", "Kochbuch"]);
    assert.deepEqual(out.map((g) => g.name), ["Kochbuch"]);
  });

  test("returns an empty array for a non-array input", () => {
    assert.deepEqual(geschenke.normalizeItems(undefined), []);
  });
});

describe("applySwipe", () => {
  test("adds a nope-swiped gift to the block-list only", () => {
    const state = { version: 1, suggested: [{ name: "Herbststrauß" }], liked: [] };
    const next = geschenke.applySwipe(state, { name: "Handgemachte Wolldecke", description: "Kuschelig" }, "nope");
    assert.deepEqual(next.suggested.map((g) => g.name), ["Herbststrauß", "Handgemachte Wolldecke"]);
    assert.deepEqual(next.liked, []);
  });

  test("adds a like-swiped gift to the block-list and the liked list", () => {
    const state = { version: 1, suggested: [{ name: "Herbststrauß" }], liked: [] };
    const next = geschenke.applySwipe(state, { name: "Handgemachte Wolldecke" }, "like");
    assert.deepEqual(next.suggested.map((g) => g.name), ["Herbststrauß", "Handgemachte Wolldecke"]);
    assert.deepEqual(next.liked.map((g) => g.name), ["Handgemachte Wolldecke"]);
  });

  test("accepts a plain string gift", () => {
    const state = { version: 1, suggested: [], liked: [] };
    const next = geschenke.applySwipe(state, "Kochbuch", "like");
    assert.deepEqual(next.suggested.map((g) => g.name), ["Kochbuch"]);
    assert.deepEqual(next.liked.map((g) => g.name), ["Kochbuch"]);
  });

  test("does not duplicate a gift already in the block-list", () => {
    const state = { version: 1, suggested: [{ name: "Herbststrauß" }], liked: [{ name: "Herbststrauß" }] };
    const next = geschenke.applySwipe(state, { name: "Herbststrauß" }, "nope");
    assert.deepEqual(next.suggested.map((g) => g.name), ["Herbststrauß"]);
    assert.deepEqual(next.liked.map((g) => g.name), ["Herbststrauß"]);
  });

  test("does not duplicate a gift in the block-list (case-insensitive)", () => {
    const state = { version: 1, suggested: [{ name: "Kochbuch" }], liked: [] };
    const next = geschenke.applySwipe(state, { name: "kochbuch" }, "nope");
    assert.deepEqual(next.suggested.map((g) => g.name), ["Kochbuch"]);
    assert.deepEqual(next.liked, []);
  });

  test("does not duplicate a gift in the liked list (case-insensitive)", () => {
    const state = { version: 1, suggested: [{ name: "Herbststrauß" }], liked: [{ name: "herbststrauß" }] };
    const next = geschenke.applySwipe(state, { name: "Herbststrauß" }, "like");
    assert.deepEqual(next.suggested.map((g) => g.name), ["Herbststrauß"]);
    assert.deepEqual(next.liked.map((g) => g.name), ["herbststrauß"]);
  });

  test("keeps the version and handles a missing state", () => {
    const next = geschenke.applySwipe(null, { name: "Kochbuch" }, "like");
    assert.equal(next.version, 1);
    assert.deepEqual(next.suggested.map((g) => g.name), ["Kochbuch"]);
    assert.deepEqual(next.liked.map((g) => g.name), ["Kochbuch"]);
  });

  test("keeps the existing state for a missing gift", () => {
    // applySwipe is only ever called with a real swiped gift; if it is not,
    // the lists must be preserved (the original dropped them).
    const next = geschenke.applySwipe({ version: 1, suggested: [{ name: "Herbststrauß" }], liked: [] }, null, "like");
    assert.equal(next.version, 1);
    assert.deepEqual(next.suggested.map((g) => g.name), ["Herbststrauß"]);
    assert.deepEqual(next.liked, []);
  });

  test("does not mutate the original state", () => {
    const state = { version: 1, suggested: [{ name: "Herbststrauß" }], liked: [{ name: "Herbststrauß" }] };
    geschenke.applySwipe(state, { name: "Kochbuch" }, "like");
    assert.deepEqual(state.suggested.map((g) => g.name), ["Herbststrauß"]);
    assert.deepEqual(state.liked.map((g) => g.name), ["Herbststrauß"]);
  });
});

describe("formatCopyText", () => {
  test("formats each like as a markdown bullet in like order", () => {
    const text = geschenke.formatCopyText([
      { name: "Herbststrauß" },
      { name: "Handgemachte Wolldecke" },
      { name: "Kochbuch" },
    ]);
    assert.equal(text, "- Herbststrauß\n- Handgemachte Wolldecke\n- Kochbuch");
  });

  test("accepts plain string entries", () => {
    const text = geschenke.formatCopyText(["Herbststrauß", "Kochbuch"]);
    assert.equal(text, "- Herbststrauß\n- Kochbuch");
  });

  test("returns an empty string for no likes", () => {
    assert.equal(geschenke.formatCopyText([]), "");
  });

  test("returns an empty string for a non-array input", () => {
    assert.equal(geschenke.formatCopyText(undefined), "");
    assert.equal(geschenke.formatCopyText(null), "");
  });
});

describe("normalizeItems — card mode sanity check", () => {
  test("mtg normalizes card names and dedups case-insensitively", () => {
    const out = MODES.mtg.normalizeItems(["Sol Ring", "sol ring", "Command Tower"]);
    assert.deepEqual(out, ["Sol Ring", "Command Tower"]);
  });
});
