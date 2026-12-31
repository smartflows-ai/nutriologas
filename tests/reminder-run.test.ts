// Regression for ticket #16: the reminder run must not stop on one bad visit, and a failed send must be reported.
// Run: npx tsx --test local-utils/reminder-run.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { reminderRunStatus, runReminderBatch, type ReminderBatchResult, type ReminderDeps, type ReminderVisit } from "../src/lib/reminder-run";

const HOUR = 60 * 60 * 1000;
const NOW = new Date("2026-11-02T18:00:00.000Z");

function visit(overrides: Partial<ReminderVisit> = {}): ReminderVisit {
  return {
    id: "a1",
    tenantId: "t1",
    customerPhone: "525500000001",
    customerName: null,
    appointmentDate: new Date(NOW.getTime() + 23 * HOUR), // reminder (24 h before) was due 1 h ago
    createdAt: new Date(NOW.getTime() - 48 * HOUR),
    reminderSentAt: null,
    confirmationRequestedAt: null,
    confirmationDeadlineAt: null,
    timeSetAt: null,
    reminderAttempts: 0,
    customerConfirmedAt: null,
    autoReleasedAt: null,
    externalProvider: null,
    externalEventId: null,
    productName: "Consulta",
    tenant: {
      name: "Clinica",
      messageLanguage: "es",
      reminderLeadMinutes: 24 * 60,
      confirmationRequired: true,
      timeZone: "America/Mexico_City",
      confirmationDeadlineMinutes: 120,
      reminderTemplate: null,
      confirmationTemplate: null,
      cancellationTemplate: null,
    },
    ...overrides,
  };
}

/** A visit whose confirmation deadline already passed without an answer. */
function overdue(id: string): ReminderVisit {
  return visit({
    id,
    appointmentDate: new Date(NOW.getTime() + 1 * HOUR),
    reminderSentAt: new Date(NOW.getTime() - 20 * HOUR),
    confirmationRequestedAt: new Date(NOW.getTime() - 20 * HOUR),
    confirmationDeadlineAt: new Date(NOW.getTime() - HOUR),
  });
}

function fakeDeps(overrides: Partial<ReminderDeps> = {}) {
  const calls = {
    sent: [] as string[],
    marked: [] as string[],
    charged: [] as string[],
    released: [] as string[],
    failed: [] as { id: string; reason: string; now: Date }[],
  };
  const deps: ReminderDeps = {
    send: async (v) => {
      calls.sent.push(v.id);
      return { success: true };
    },
    markSent: async (v) => void calls.marked.push(v.id),
    recordFailure: async (v, reason, now) => void calls.failed.push({ id: v.id, reason, now }),
    charge: async (tenantId) => void calls.charged.push(tenantId),
    release: async (v) => {
      calls.released.push(v.id);
      return { customerNotified: true };
    },
    ...overrides,
  };
  return { deps, calls };
}

test("sends a due reminder, marks it and charges once", async () => {
  const { deps, calls } = fakeDeps();
  const result = await runReminderBatch([visit()], NOW, deps, { dryRun: false });
  assert.equal(result.sent, 1);
  assert.deepEqual(calls.marked, ["a1"]);
  assert.deepEqual(calls.charged, ["t1"]);
  assert.equal(result.failures.length, 0);
});

test("a visit without phone is skipped, never sent", async () => {
  const { deps, calls } = fakeDeps();
  const result = await runReminderBatch([visit({ customerPhone: null })], NOW, deps, { dryRun: false });
  assert.equal(result.skipped, 1);
  assert.equal(calls.sent.length, 0);
});

test("a failed send is reported with its reason and is neither marked nor charged", async () => {
  const { deps, calls } = fakeDeps({ send: async () => ({ success: false, reason: "WhatsApp no esta conectado" }) });
  const result = await runReminderBatch([visit()], NOW, deps, { dryRun: false });
  assert.equal(result.failed, 1);
  assert.equal(calls.marked.length, 0);
  assert.equal(calls.charged.length, 0);
  assert.deepEqual(result.failures, [{ appointmentId: "a1", tenantId: "t1", kind: "send_failed", reason: "WhatsApp no esta conectado" }]);
});

test("an exception on one visit does not stop the visits after it", async () => {
  const { deps, calls } = fakeDeps({
    release: async (v) => {
      if (v.id === "boom") throw new Error("database timeout");
      return { customerNotified: true };
    },
  });
  const result = await runReminderBatch([overdue("boom"), visit({ id: "next" })], NOW, deps, { dryRun: false });
  assert.deepEqual(calls.marked, ["next"], "the second visit still gets its reminder");
  assert.equal(result.sent, 1);
  assert.equal(result.failures[0].appointmentId, "boom");
  assert.equal(result.failures[0].kind, "exception");
  assert.match(result.failures[0].reason, /database timeout/);
});

test("a release whose cancellation text was not delivered is reported", async () => {
  const { deps } = fakeDeps({ release: async () => ({ customerNotified: false }) });
  const result = await runReminderBatch([overdue("r1")], NOW, deps, { dryRun: false });
  assert.equal(result.released, 1, "the visit is still released");
  assert.equal(result.failures[0].kind, "cancellation_not_sent");
});

test("dry run lists the work and touches nothing", async () => {
  const { deps, calls } = fakeDeps();
  const result = await runReminderBatch([visit(), overdue("r1")], NOW, deps, { dryRun: true });
  assert.equal(result.actions.length, 2);
  assert.equal(calls.sent.length + calls.marked.length + calls.charged.length + calls.released.length, 0);
});

// ── Ban prevention: strict consent, opt-out, quiet hours, per-instance cap ──

const CONSENTED = { whatsappConsentAt: new Date(NOW.getTime() - HOUR) };

test("opt-out blocks the reminder in any mode and sends nothing", async () => {
  for (const mode of ["SHADOW", "ENFORCE"] as const) {
    const { deps, calls } = fakeDeps();
    const v = visit({ optedOutAt: NOW, tenant: { ...visit().tenant, messagingPolicyMode: mode } });
    const result = await runReminderBatch([v], NOW, deps, { dryRun: false });
    assert.equal(result.blocked, 1);
    assert.equal(result.sent, 0);
    assert.equal(calls.sent.length, 0);
  }
});

test("ENFORCE mode with no consent blocks; with consent it sends", async () => {
  const blockedDeps = fakeDeps();
  const noConsent = visit({ tenant: { ...visit().tenant, messagingPolicyMode: "ENFORCE" } });
  const r1 = await runReminderBatch([noConsent], NOW, blockedDeps.deps, { dryRun: false });
  assert.equal(r1.blocked, 1);
  assert.equal(blockedDeps.calls.sent.length, 0);

  const okDeps = fakeDeps();
  const withConsent = visit({ ...CONSENTED, tenant: { ...visit().tenant, messagingPolicyMode: "ENFORCE" } });
  const r2 = await runReminderBatch([withConsent], NOW, okDeps.deps, { dryRun: false });
  assert.equal(r2.sent, 1);
  assert.equal(r2.blocked, 0);
});

test("SHADOW mode with no consent sends but flags it would block", async () => {
  const { deps, calls } = fakeDeps();
  const v = visit({ tenant: { ...visit().tenant, messagingPolicyMode: "SHADOW" } });
  const result = await runReminderBatch([v], NOW, deps, { dryRun: false });
  assert.equal(result.sent, 1);
  assert.equal(result.shadowWouldBlock, 1);
  assert.equal(calls.sent.length, 1);
});

test("a night-time reminder is held for quiet hours when the visit allows it", async () => {
  const night = new Date("2026-11-02T08:00:00.000Z"); // 02:00 in America/Mexico_City
  const { deps, calls } = fakeDeps();
  const v = visit({
    ...CONSENTED,
    appointmentDate: new Date(night.getTime() + 23 * HOUR),
  });
  const result = await runReminderBatch([v], night, deps, { dryRun: false });
  assert.equal(result.deferred, 1);
  assert.equal(result.sent, 0);
  assert.equal(calls.sent.length, 0);
});

test("per-instance cap: at most 3 sends for one tenant in a run, the rest deferred", async () => {
  const { deps, calls } = fakeDeps();
  const visits = ["a", "b", "c", "d"].map((id) => visit({ id, ...CONSENTED }));
  const result = await runReminderBatch(visits, NOW, deps, { dryRun: false });
  assert.equal(result.sent, 3);
  assert.equal(result.deferred, 1);
  assert.equal(calls.sent.length, 3);
});

test("the cap is per tenant, not global", async () => {
  const { deps, calls } = fakeDeps();
  const visits = [
    ...["a", "b", "c", "d"].map((id) => visit({ id, tenantId: "t1", ...CONSENTED })),
    ...["e", "f", "g", "h"].map((id) => visit({ id, tenantId: "t2", ...CONSENTED })),
  ];
  const result = await runReminderBatch(visits, NOW, deps, { dryRun: false });
  assert.equal(result.sent, 6); // 3 per tenant
  assert.equal(result.deferred, 2);
  assert.equal(calls.sent.length, 6);
});

function batch(overrides: Partial<ReminderBatchResult>): ReminderBatchResult {
  return { sent: 0, released: 0, skipped: 0, failed: 0, blocked: 0, shadowWouldBlock: 0, deferred: 0, failures: [], actions: [], ...overrides };
}

test("HTTP status is 502 when every attempted send failed", () => {
  assert.equal(reminderRunStatus(batch({ sent: 0, failed: 2 }), false), 502);
});

test("HTTP status is 200 when at least one send worked, even if another failed", () => {
  assert.equal(reminderRunStatus(batch({ sent: 1, failed: 1 }), false), 200);
});

test("HTTP status is 200 when nothing was attempted", () => {
  assert.equal(reminderRunStatus(batch({}), false), 200);
});

test("HTTP status is 200 on a dry run, whatever the counts", () => {
  assert.equal(reminderRunStatus(batch({ sent: 0, failed: 3 }), true), 200);
});

test("a failed send is recorded on the visit with its reason and the run time", async () => {
  const { deps, calls } = fakeDeps({ send: async () => ({ success: false, reason: "instancia desconectada" }) });
  await runReminderBatch([visit()], NOW, deps, { dryRun: false });
  assert.deepEqual(calls.failed, [{ id: "a1", reason: "instancia desconectada", now: NOW }]);
});

test("a successful send records no failure", async () => {
  const { deps, calls } = fakeDeps();
  await runReminderBatch([visit()], NOW, deps, { dryRun: false });
  assert.equal(calls.failed.length, 0);
});

test("a dry run records no failure", async () => {
  const { deps, calls } = fakeDeps({ send: async () => ({ success: false, reason: "x" }) });
  await runReminderBatch([visit()], NOW, deps, { dryRun: true });
  assert.equal(calls.failed.length, 0);
});

test("if recording the failure itself breaks, the send failure is still reported and the run continues", async () => {
  const { deps, calls } = fakeDeps({
    send: async (v) => (v.id === "bad" ? { success: false, reason: "rechazado" } : { success: true }),
    recordFailure: async () => {
      throw new Error("db down");
    },
  });
  const result = await runReminderBatch([visit({ id: "bad" }), visit({ id: "good" })], NOW, deps, { dryRun: false });
  assert.equal(result.failures[0].kind, "send_failed");
  assert.equal(result.failures[0].reason, "rechazado");
  assert.deepEqual(calls.marked, ["good"]);
});

test("a visit the customer confirmed is never released, even after the deadline", async () => {
  const { deps, calls } = fakeDeps();
  const confirmed = { ...overdue("c1"), customerConfirmedAt: new Date(NOW.getTime() - 30 * 60 * 1000) };
  const result = await runReminderBatch([confirmed], NOW, deps, { dryRun: false });
  assert.equal(result.released, 0);
  assert.deepEqual(calls.released, []);
  assert.equal(result.failures.length, 0);
});

// Confirmed means customerConfirmedAt is set (SI reply, Confirmations tab, or Confirmar in Citas).
// The status alone never counts: the bot creates its bookings CONFIRMED before the customer confirms.

/** Sends the visit through the job and returns the one text it sent. */
async function sentText(v: ReminderVisit): Promise<string> {
  const texts: string[] = [];
  const { deps } = fakeDeps({ send: async (_visit, text) => (texts.push(text), { success: true }) });
  await runReminderBatch([v], NOW, deps, { dryRun: false });
  assert.equal(texts.length, 1, "exactly one reminder is sent");
  return texts[0];
}

/** Request and reminder due at the same moment: a confirmed visit gets the reminder at once. */
const bothDue = { ...visit().tenant, confirmationLeadMinutes: 1440, reminderLeadMinutes: 1440 };

test("a visit confirmed before its reminder gets the plain reminder, without asking to reply", async () => {
  const plain = await sentText(visit({ tenant: { ...bothDue, confirmationRequired: false } }));
  const asking = await sentText(visit({ tenant: bothDue }));
  assert.notEqual(asking, plain, "sanity: the confirmation request changes the text");
  assert.equal(await sentText(visit({ tenant: bothDue, customerConfirmedAt: new Date(NOW.getTime() - 2 * HOUR) })), plain);
});

test("dry run lists a confirmed visit's reminder without the confirmation request", async () => {
  const { deps } = fakeDeps();
  const result = await runReminderBatch([visit({ tenant: bothDue, customerConfirmedAt: new Date(NOW.getTime() - 2 * HOUR) })], NOW, deps, { dryRun: true });
  assert.equal(result.actions.length, 1);
  const action = result.actions[0] as { action: string; confirmation?: boolean };
  assert.equal(action.action, "remind");
  assert.equal(action.confirmation, false);
});

// Regression (review of the first fix): a bot booking has no customerConfirmedAt; the job must still ask and release.
// The fixture carries no status on purpose: the job must not depend on it.
test("an unconfirmed visit still asks to reply SI and is released after the deadline", async () => {
  const { deps } = fakeDeps();
  const planned = await runReminderBatch([visit()], NOW, deps, { dryRun: true });
  assert.equal((planned.actions[0] as { confirmation?: boolean }).confirmation, true);

  const { deps: releaseDeps, calls } = fakeDeps();
  const result = await runReminderBatch([overdue("bot1")], NOW, releaseDeps, { dryRun: false });
  assert.equal(result.released, 1);
  assert.deepEqual(calls.released, ["bot1"]);
});

test("the job decides on customerConfirmedAt, never on the appointment status", () => {
  const src = readFileSync(path.join(__dirname, "..", "src", "lib", "reminder-run.ts"), "utf8");
  assert.match(src, /const isConfirmed = visit\.customerConfirmedAt !== null;/);
  assert.doesNotMatch(src, /visit\.status/);
});

test("the Confirmar button in Citas records customerConfirmedAt", () => {
  const src = readFileSync(path.join(__dirname, "..", "src", "app", "api", "appointments", "[id]", "route.ts"), "utf8");
  assert.match(src, /status === "CONFIRMED" && !appointment\.customerConfirmedAt/);
  assert.match(src, /dataToUpdate\.customerConfirmedAt = new Date\(\)/);
});

// ── Confirmation facts: what was asked and until when ──

test("a reminder that goes out after its deadline asks nothing and can never release the visit", async () => {
  const marks: unknown[] = [];
  const { deps, calls } = fakeDeps({ markSent: async (_v, _now, asked) => void marks.push(asked) });
  // Release is 2 h before; the visit is in 1 h: the send was delayed past the deadline.
  await runReminderBatch([visit({ appointmentDate: new Date(NOW.getTime() + HOUR) })], NOW, deps, { dryRun: false });
  assert.equal(calls.sent.length, 1, "the customer still gets the reminder");
  assert.deepEqual(marks, [undefined], "no request is recorded");
});

test("a request records the deadline it stated", async () => {
  const marks: unknown[] = [];
  const { deps } = fakeDeps({ markSent: async (_v, _now, asked) => void marks.push(asked) });
  const v = visit();
  await runReminderBatch([v], NOW, deps, { dryRun: false });
  assert.deepEqual(marks, [{ deadline: new Date(v.appointmentDate.getTime() - 2 * HOUR) }]);
});

test("release follows the deadline the customer was told, not today's settings", async () => {
  const { deps, calls } = fakeDeps();
  const told = overdue("told");
  const later = { ...told, id: "later", confirmationDeadlineAt: new Date(NOW.getTime() + HOUR / 2) };
  const byHand = { ...told, id: "byHand", confirmationDeadlineAt: null };
  const settingOff = { ...told, id: "off", tenant: { ...told.tenant, confirmationRequired: false } };
  await runReminderBatch([later, byHand, settingOff], NOW, deps, { dryRun: false });
  assert.deepEqual(calls.released, []);
});

test("a release that found the visit changed is not counted", async () => {
  const { deps } = fakeDeps({ release: async () => ({ released: false, customerNotified: true }) });
  const result = await runReminderBatch([overdue("r1")], NOW, deps, { dryRun: false });
  assert.equal(result.released, 0);
});

// prisma/sql/43: a deadline that passed while the reminders were off is not released when they come back on.
test("a deadline that passed before the reminders came back on is not released by the job", async () => {
  const { deps, calls } = fakeDeps();
  const v = overdue("paused1");
  const resumedAfterDeadline = new Date(NOW.getTime() - 30 * 60 * 1000); // deadline was NOW-1h
  const result = await runReminderBatch([{ ...v, tenant: { ...v.tenant, autoReleaseEnabled: true, remindersResumedAt: resumedAfterDeadline } }], NOW, deps, { dryRun: false });
  assert.equal(result.released, 0);
  assert.deepEqual(calls.released, []);
});

test("a deadline after the reminders came back on is released as before", async () => {
  const { deps, calls } = fakeDeps();
  const v = overdue("resumed1");
  const resumedEarlier = new Date(NOW.getTime() - 2 * HOUR); // deadline NOW-1h is after this
  const result = await runReminderBatch([{ ...v, tenant: { ...v.tenant, autoReleaseEnabled: true, remindersResumedAt: resumedEarlier } }], NOW, deps, { dryRun: false });
  assert.equal(result.released, 1);
  assert.deepEqual(calls.released, ["resumed1"]);
});
