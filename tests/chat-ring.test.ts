// tests/chat-ring.test.ts
// The new-message sound (plan importadas-mover-google §D; owner, 2026-12-19): it rings once when a patient's message
// raises any chat's count; never on the first load, never for a count that stays or goes down; not when muted on this
// computer; once for two open tabs (best effort).
// Run with: npx tsx --test tests/chat-ring.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { RING_DEDUP_MS, ringAllowed, shouldRing, unreadSnapshotOf } from "../src/lib/chat-ring";

const snap = (counts: Record<string, number>) => counts;

test("snapshot: each chat's count, a missing count is 0", () => {
  assert.deepEqual(unreadSnapshotOf([{ id: "a", unreadCount: 2 }, { id: "b" }, { id: "c", unreadCount: null }]), { a: 2, b: 0, c: 0 });
  assert.deepEqual(unreadSnapshotOf([]), {});
});

test("first poll after loading only sets the baseline: nothing rings on load or reload", () => {
  assert.equal(shouldRing(null, snap({ a: 5 })), false);
});

test("a count that rose rings, once for many", () => {
  assert.equal(shouldRing(snap({ a: 0, b: 1 }), snap({ a: 1, b: 1 })), true);
  assert.equal(shouldRing(snap({ a: 0, b: 1 }), snap({ a: 3, b: 4 })), true);
});

test("a new chat that already has a count rings; a new chat at 0 does not", () => {
  assert.equal(shouldRing(snap({ a: 0 }), snap({ a: 0, b: 1 })), true);
  assert.equal(shouldRing(snap({ a: 0 }), snap({ a: 0, b: 0 })), false);
});

test("no rise, a read chat, or a deleted chat never rings", () => {
  assert.equal(shouldRing(snap({ a: 2 }), snap({ a: 2 })), false);
  assert.equal(shouldRing(snap({ a: 2 }), snap({ a: 0 })), false);
  assert.equal(shouldRing(snap({ a: 2, b: 1 }), snap({ a: 2 })), false);
});

test("muted on this computer: silent", () => {
  assert.equal(ringAllowed({ muted: true, lastRingAt: null, now: 10_000 }), false);
  assert.equal(ringAllowed({ muted: false, lastRingAt: null, now: 10_000 }), true);
});

test("another tab rang a moment ago: this one stays silent (best effort)", () => {
  assert.equal(ringAllowed({ muted: false, lastRingAt: 10_000, now: 10_000 + RING_DEDUP_MS - 1 }), false);
  assert.equal(ringAllowed({ muted: false, lastRingAt: 10_000, now: 10_000 + RING_DEDUP_MS }), true);
  // A clock that went back never silences it for good.
  assert.equal(ringAllowed({ muted: false, lastRingAt: 50_000, now: 10_000 }), true);
});
