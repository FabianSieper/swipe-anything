const { test, describe } = require("node:test");
const assert = require("node:assert/strict");

const { createSession } = require("../logic.js");

const solRing = { name: "Sol Ring", manaCost: "{1}{G}" };
const bloodghast = { name: "Bloodghast", manaCost: "{2}{B}{B}" };
const commandTower = { name: "Command Tower", manaCost: "" };

const pool = [solRing, bloodghast, commandTower];

describe("createSession", () => {
  test("current() returns the first card and peek() returns the next", () => {
    const session = createSession(pool);
    assert.equal(session.current().name, "Sol Ring");
    assert.equal(session.peek().name, "Bloodghast");
    assert.equal(session.peek(1).name, "Bloodghast");
  });

  test("swipe('like') moves to the next card and records the like", () => {
    const session = createSession(pool);
    const result = session.swipe("like");
    assert.equal(result.card, "Sol Ring");
    assert.equal(result.decision, "like");
    assert.equal(result.remaining, 2);
    assert.equal(result.liked, true);
    assert.equal(session.current().name, "Bloodghast");
    assert.deepEqual(session.likes().map((c) => c.name), ["Sol Ring"]);
    assert.deepEqual(session.disliked(), []);
  });

  test("swipe('nope') moves to the next card and records the dislike", () => {
    const session = createSession(pool);
    const result = session.swipe("nope");
    assert.equal(result.card, "Sol Ring");
    assert.equal(result.decision, "nope");
    assert.equal(result.remaining, 2);
    assert.equal(result.liked, false);
    assert.deepEqual(session.likes(), []);
    assert.deepEqual(session.disliked().map((c) => c.name), ["Sol Ring"]);
  });

  test("swipes accumulate likes and dislikes in order", () => {
    const session = createSession(pool);
    session.swipe("like");
    session.swipe("nope");
    session.swipe("like");
    assert.deepEqual(session.likes().map((c) => c.name), ["Sol Ring", "Command Tower"]);
    assert.deepEqual(session.disliked().map((c) => c.name), ["Bloodghast"]);
    assert.equal(session.remaining(), 0);
    assert.equal(session.isEmpty(), true);
    assert.equal(session.current(), null);
  });

  test("swipe on an empty session returns null and does not change the state", () => {
    const session = createSession([solRing]);
    session.swipe("like");
    const result = session.swipe("nope");
    assert.equal(result, null);
    assert.deepEqual(session.likes().map((c) => c.name), ["Sol Ring"]);
    assert.equal(session.remaining(), 0);
  });

  test("swipe with an invalid decision throws", () => {
    const session = createSession(pool);
    assert.throws(() => session.swipe("maybe"), TypeError);
  });

  test("peek past the end returns null", () => {
    const session = createSession([solRing]);
    assert.equal(session.peek(1), null);
  });

  test("initial liked list is carried into the session", () => {
    const previous = [{ name: "Vampire Hexmage", manaCost: "{2}{B}" }];
    const session = createSession(pool, { initialLiked: previous });
    assert.deepEqual(session.likes().map((c) => c.name), ["Vampire Hexmage"]);
    assert.equal(session.current().name, "Sol Ring");
    assert.equal(session.remaining(), 3);
  });

  test("remaining() and total() report the pool size", () => {
    const session = createSession(pool);
    assert.equal(session.total(), 3);
    assert.equal(session.remaining(), 3);
    session.swipe("like");
    assert.equal(session.remaining(), 2);
  });
});

describe("undo", () => {
  test("restores the most recently swiped card to the pool", () => {
    const session = createSession(pool);
    session.swipe("like");
    assert.equal(session.current().name, "Bloodghast");
    const card = session.undo();
    assert.equal(card.name, "Sol Ring");
    assert.equal(session.current().name, "Sol Ring");
    assert.equal(session.remaining(), 3);
  });

  test("removes the card from the session like list", () => {
    const session = createSession(pool);
    session.swipe("like");
    session.undo();
    assert.deepEqual(session.likes(), []);
  });

  test("removes the card from the session dislike list", () => {
    const session = createSession(pool);
    session.swipe("nope");
    session.undo();
    assert.deepEqual(session.disliked(), []);
  });

  test("returns null when there is nothing to undo", () => {
    const session = createSession(pool);
    assert.equal(session.undo(), null);
  });

  test("undoes only the last swipe, not earlier ones", () => {
    const session = createSession(pool);
    session.swipe("like");
    session.swipe("nope");
    session.undo();
    assert.equal(session.current().name, "Bloodghast");
    assert.deepEqual(session.likes().map((c) => c.name), ["Sol Ring"]);
    assert.deepEqual(session.disliked(), []);
  });
});
