// tests/reminder-timing-rules.test.ts
// Run: npx tsx --test tests/reminder-timing-rules.test.ts
// What the settings store and refuse for the two send times (request to confirm and reminder).
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveTimingSave, timingProblem, type StoredTiming } from "../src/lib/reminder-timing-rules";

const stored = (over: Partial<StoredTiming> = {}): StoredTiming => ({
  confirmationRequired: true,
  confirmationLeadMinutes: null,
  reminderLeadMinutes: 1440,
  confirmationDeadlineMinutes: 120,
  autoReleaseEnabled: true,
  ...over,
});

test("the first change of the reminder keeps the request where it was", () => {
  const { write, next } = resolveTimingSave(stored(), { reminderLeadMinutes: 90 });
  assert.deepEqual(write, { confirmationLeadMinutes: 1440, reminderLeadMinutes: 90 });
  assert.equal(next.confirmationLeadMinutes, 1440);
});

test("the first change of the request keeps the reminder the screen showed", () => {
  const { write } = resolveTimingSave(stored(), { confirmationLeadMinutes: 2880 });
  assert.deepEqual(write, { confirmationLeadMinutes: 2880, reminderLeadMinutes: 120 });
});

test("turning the confirmation on stores the request one day before the reminder", () => {
  const { write } = resolveTimingSave(stored({ confirmationRequired: false, reminderLeadMinutes: 90 }), { confirmationRequired: true });
  assert.deepEqual(write, { confirmationLeadMinutes: 1530, reminderLeadMinutes: 90 });
});

test("a save that does not touch the times stores no time", () => {
  assert.deepEqual(resolveTimingSave(stored(), {}).write, {});
});

test("saved times are only rewritten when they change", () => {
  const { write } = resolveTimingSave(stored({ confirmationLeadMinutes: 1440, reminderLeadMinutes: 120 }), { reminderLeadMinutes: 60 });
  assert.deepEqual(write, {});
});

test("the request goes at least 30 minutes before the reminder", () => {
  assert.equal(timingProblem({ ...stored(), confirmationLeadMinutes: 120, reminderLeadMinutes: 120 }), "order");
  assert.equal(timingProblem({ ...stored({ autoReleaseEnabled: false }), confirmationLeadMinutes: 150, reminderLeadMinutes: 120 }), null);
});

test("with the release on, the request leaves at least 30 minutes to answer", () => {
  const t = { ...stored(), confirmationLeadMinutes: 240, reminderLeadMinutes: 60 };
  assert.equal(timingProblem({ ...t, confirmationDeadlineMinutes: 240 }), "window");
  assert.equal(timingProblem({ ...t, confirmationDeadlineMinutes: 210 }), null);
  assert.equal(timingProblem({ ...t, confirmationDeadlineMinutes: 240, autoReleaseEnabled: false }), null);
});

test("the reminder may go out after the release deadline", () => {
  assert.equal(timingProblem({ ...stored(), confirmationLeadMinutes: 1440, reminderLeadMinutes: 90 }), null);
});

test("without confirmation only the reminder counts", () => {
  assert.equal(timingProblem({ ...stored({ confirmationRequired: false }), confirmationLeadMinutes: 60, reminderLeadMinutes: 1440 }), null);
});

test("with the reminder off the request has no reminder to go before", () => {
  const t = { ...stored({ visitReminderEnabled: false }), confirmationLeadMinutes: 240, reminderLeadMinutes: 1440 };
  assert.equal(timingProblem({ ...t, confirmationDeadlineMinutes: 120 }), null);
  assert.equal(timingProblem({ ...t, confirmationDeadlineMinutes: 240 }), "window");
});

test("turning the reminder back on brings the order rule back", () => {
  const off = stored({ visitReminderEnabled: false, confirmationLeadMinutes: 240, reminderLeadMinutes: 1440 });
  assert.equal(timingProblem(resolveTimingSave(off, { visitReminderEnabled: true }).next), "order");
});
