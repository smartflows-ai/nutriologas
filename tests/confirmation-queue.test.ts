// tests/confirmation-queue.test.ts
// Ticket #219: which visits the Confirmations tab lists and what each row may do.
// - A visit that is not imported: as before (reminder sent, not confirmed, not released), with its deadline.
// - An imported visit never cancels by itself. It is listed once its reminder went out, or when it was imported after
//   its reminder moment and so got no message. "Liberar ahora" only when it got a message AND the business asks to
//   confirm (arch, 8-dic): otherwise the release text would tell someone who was never asked.
// Run: npx tsx --test tests/confirmation-queue.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { CONFIRMATION_QUEUE, IMPORTED_NOT_MESSAGED, queueEntry } from "../src/lib/confirmation-queue";
import { AWAITING_CONFIRMATION } from "../src/lib/reminders";

const HOUR = 60 * 60 * 1000;
const APPT = new Date("2026-12-11T17:00:00.000Z");
const ASKS = { reminderLeadMinutes: 24 * 60, confirmationLeadMinutes: 24 * 60, confirmationRequired: true };
const PLAIN = { reminderLeadMinutes: 24 * 60, confirmationLeadMinutes: 24 * 60, confirmationRequired: false };

const v = (o: { bookingChannel?: string | null; reminderSentAt?: Date | null; createdAt?: Date; asked?: Date | null; deadline?: Date | null }) => ({
  bookingChannel: o.bookingChannel ?? null,
  reminderSentAt: o.reminderSentAt ?? null,
  // By default a sent reminder asked to confirm and stated a deadline.
  confirmationRequestedAt: "asked" in o ? o.asked ?? null : o.reminderSentAt ?? null,
  confirmationDeadlineAt: "deadline" in o ? o.deadline ?? null : o.reminderSentAt ? APPT : null,
  createdAt: o.createdAt ?? new Date(APPT.getTime() - 72 * HOUR),
  appointmentDate: APPT,
});

const SENT = new Date(APPT.getTime() - 24 * HOUR);
const EARLY = new Date(APPT.getTime() - 72 * HOUR); // imported before its reminder moment (24 h before)
const LATE = new Date(APPT.getTime() - 10 * HOUR); // imported after it

test("a visit that is not imported: listed only once its reminder went out, with its deadline and Liberar ahora", () => {
  for (const channel of [null, "WHATSAPP", "WEB"]) {
    assert.deepEqual(queueEntry(v({ bookingChannel: channel, reminderSentAt: SENT }), ASKS), {
      imported: false,
      note: "deadline",
      canRelease: true,
    });
    assert.equal(queueEntry(v({ bookingChannel: channel }), ASKS), null);
  }
});

test("with the confirmation off, a visit that was asked cannot be released, not even by hand", () => {
  const OFF = { ...ASKS, confirmationRequired: false };
  assert.equal(queueEntry(v({ asked: SENT, deadline: null }), OFF)?.canRelease, false);
});

test("a visit asked by hand has no deadline and says so; a plain reminder alone is not a request", () => {
  assert.deepEqual(queueEntry(v({ asked: SENT, deadline: null }), ASKS), { imported: false, note: "no_deadline", canRelease: true });
  assert.equal(queueEntry(v({ reminderSentAt: SENT, asked: null }), ASKS), null);
});

test("imported and asked to confirm: never cancels by itself, the team may release it", () => {
  assert.deepEqual(queueEntry(v({ bookingChannel: "IMPORT", reminderSentAt: SENT }), ASKS), {
    imported: true,
    note: "imported_asked",
    canRelease: true,
  });
});

test("imported with only the plain reminder (confirmation off): listed, no Liberar ahora", () => {
  assert.deepEqual(queueEntry(v({ bookingChannel: "IMPORT", reminderSentAt: SENT, asked: null }), PLAIN), {
    imported: true,
    note: "imported_plain",
    canRelease: false,
  });
});

test("imported after its reminder moment: listed as 'no message sent', only Confirmar", () => {
  for (const tenant of [ASKS, PLAIN]) {
    assert.deepEqual(queueEntry(v({ bookingChannel: "IMPORT", createdAt: LATE }), tenant), {
      imported: true,
      note: "imported_no_message",
      canRelease: false,
    });
  }
});

test("imported before its reminder moment and not sent yet: not listed, its message is still to come", () => {
  assert.equal(queueEntry(v({ bookingChannel: "IMPORT", createdAt: EARLY }), ASKS), null);
});

test("the list asks the database for the visits of today's rule plus the imported ones with no message", () => {
  assert.deepEqual(IMPORTED_NOT_MESSAGED, {
    status: { in: ["PENDING", "CONFIRMED"] },
    bookingChannel: "IMPORT",
    confirmationRequestedAt: null,
    customerConfirmedAt: null,
    autoReleasedAt: null,
  });
  assert.deepEqual(CONFIRMATION_QUEUE, { OR: [AWAITING_CONFIRMATION, IMPORTED_NOT_MESSAGED] });
});

test("a deadline that passed before the reminders came back on: the row says the team decides, manual release stays", () => {
  const deadline = new Date(APPT.getTime() - HOUR);
  const on = { ...ASKS, autoReleaseEnabled: true };
  assert.deepEqual(queueEntry(v({ asked: SENT, deadline }), { ...on, remindersResumedAt: new Date(APPT.getTime() - 30 * 60000) }), {
    imported: false,
    note: "expired_while_paused",
    canRelease: true,
  });
  assert.equal(queueEntry(v({ asked: SENT, deadline }), { ...on, remindersResumedAt: new Date(APPT.getTime() - 2 * HOUR) })?.note, "deadline");
});
