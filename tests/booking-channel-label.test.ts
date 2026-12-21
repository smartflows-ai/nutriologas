// tests/booking-channel-label.test.ts
// Ticket #245, D9: the visit panel shows by which means a visit was created ("Medio"). The stored channel becomes a text
// key; empty or unknown shows nothing, never a raw value. Pure and client-safe.
// Run with: npx tsx --test tests/booking-channel-label.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { bookingChannelKeyOf, shownBookingChannel } from "../src/lib/booking-channel-label";

test("the four channels the app writes have a text key", () => {
  assert.equal(bookingChannelKeyOf("WHATSAPP"), "whatsapp");
  assert.equal(bookingChannelKeyOf("WEB"), "web");
  assert.equal(bookingChannelKeyOf("PANEL"), "panel");
  assert.equal(bookingChannelKeyOf("IMPORT"), "import");
});

test("an empty channel (older visits) or one the app does not know has no key: nothing is shown, never the raw value", () => {
  for (const channel of [null, undefined, "", "   ", "web", "SMS", "ADMIN", "WHATSAPP "]) assert.equal(bookingChannelKeyOf(channel), null, String(channel));
});

test("a calendar event that is not a visit shows no line, even with a channel", () => {
  assert.equal(shownBookingChannel({ source: "google", bookingChannel: "WEB" }), null);
  assert.equal(shownBookingChannel({ source: "microsoft", bookingChannel: "IMPORT" }), null);
});

test("a visit shows its line, also when it is cancelled or deleted (it is a fact of origin)", () => {
  assert.equal(shownBookingChannel({ source: "native", bookingChannel: "PANEL" }), "panel");
  // A whole visit is passed (a variable, so its other fields are not a type error); status and deletion change nothing.
  const cancelled = { source: "native", bookingChannel: "WEB", status: "CANCELLED" };
  const deleted = { source: "native", bookingChannel: "WHATSAPP", deletedAt: "2026-12-20T10:00:00.000Z" };
  assert.equal(shownBookingChannel(cancelled), "web");
  assert.equal(shownBookingChannel(deleted), "whatsapp");
  assert.equal(shownBookingChannel({ source: "native", bookingChannel: null }), null);
});
