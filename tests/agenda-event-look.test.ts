// Ticket #225 / #226: the calendar block reads the same facts as the card and the chips.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isMovableLook, lookOf } from "../src/lib/agenda-event-look";

const visit = { source: "native", deletedAt: null, confirmationRequestedAt: null, autoReleasedAt: null };

test("a visit the bot stored as CONFIRMED with nobody's answer paints as pending, not confirmed", () => {
  assert.equal(lookOf({ ...visit, status: "CONFIRMED", customerConfirmedAt: null }), "scheduled");
});

test("a real confirmation paints as confirmed, whatever the stored status", () => {
  assert.equal(lookOf({ ...visit, status: "PENDING", customerConfirmedAt: "2026-12-20T10:00:00Z" }), "confirmed");
  assert.equal(lookOf({ ...visit, status: "CONFIRMED", customerConfirmedAt: "2026-12-20T10:00:00Z" }), "confirmed");
});

test("a request that went out reads as waiting, like the card", () => {
  assert.equal(
    lookOf({ ...visit, status: "PENDING", customerConfirmedAt: null, confirmationRequestedAt: "2026-12-20T10:00:00Z" }),
    "waiting",
  );
});

test("closed visits keep their own look", () => {
  assert.equal(lookOf({ ...visit, status: "COMPLETED", customerConfirmedAt: null }), "completed");
  assert.equal(lookOf({ ...visit, status: "CANCELLED", customerConfirmedAt: null }), "cancelled");
  assert.equal(lookOf({ ...visit, status: "NO_SHOW", customerConfirmedAt: null }), "no_show");
});

test("a calendar event is never a visit, and a deleted visit says so", () => {
  assert.equal(lookOf({ source: "google", status: "IN_CALENDAR" }), "in_calendar");
  assert.equal(lookOf({ source: "microsoft", status: "CANCELLED_IN_CALENDAR" }), "cancelled_in_calendar");
  assert.equal(lookOf({ ...visit, status: "PENDING", customerConfirmedAt: null, deletedAt: "2026-12-20T10:00:00Z" }), "deleted");
});

test("only active visits move or stretch", () => {
  assert.deepEqual(
    (["scheduled", "waiting", "confirmed", "completed", "cancelled", "no_show", "in_calendar", "cancelled_in_calendar", "deleted"] as const).filter(isMovableLook),
    ["scheduled", "waiting", "confirmed"],
  );
});
