// The deadline of a visit that passed while the reminders were off is not released when they come back on (prisma/sql/43).
import test from "node:test";
import assert from "node:assert/strict";
import { expiredWhilePaused } from "../src/lib/reminder-pause";

const T = new Date("2026-12-19T01:00:00.000Z");
const before = new Date(T.getTime() - 60 * 60 * 1000);
const after = new Date(T.getTime() + 60 * 60 * 1000);

test("a deadline before the moment the reminders came back on counts as expired", () => {
  assert.equal(expiredWhilePaused(before, T), true);
});

test("a deadline after the moment the reminders came back on is still released normally", () => {
  assert.equal(expiredWhilePaused(after, T), false);
});

test("never paused (null resume) or no deadline: nothing is expired", () => {
  assert.equal(expiredWhilePaused(before, null), false);
  assert.equal(expiredWhilePaused(before, undefined), false);
  assert.equal(expiredWhilePaused(null, T), false);
});
