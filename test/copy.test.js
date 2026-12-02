const { test, describe } = require("node:test");
const assert = require("node:assert/strict");

const { MODES } = require("../logic.js");

const formatCopyText = MODES.mtg.formatCopyText;

describe("formatCopyText", () => {
  test("formats each like as '1x <name>' in like order", () => {
    const text = formatCopyText([
      { name: "Sol Ring" },
      { name: "Bloodghast" },
      { name: "Command Tower" },
    ]);
    assert.equal(text, "1x Sol Ring\n1x Bloodghast\n1x Command Tower");
  });

  test("returns an empty string for no likes", () => {
    assert.equal(formatCopyText([]), "");
  });

  test("returns an empty string for a non-array input", () => {
    assert.equal(formatCopyText(undefined), "");
    assert.equal(formatCopyText(null), "");
  });
});
