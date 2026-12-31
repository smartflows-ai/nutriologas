// The release is the business's choice (prisma/sql/42-customer-texts): with confirmation asked, the visit is released
// at the deadline only when `autoReleaseEnabled` is on. Off: the request states no deadline and nothing is cancelled.
// Also the switches of the notices the panel triggers (confirmed, moved, cancelled).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deadlineShown, queueEntry } from "../src/lib/confirmation-queue";
import { planVisit } from "../src/lib/reminders";
import { noticeEnabled, releasesAtDeadline } from "../src/lib/notice-switches";
import { runReminderBatch, type ReminderDeps, type ReminderVisit } from "../src/lib/reminder-run";
import { MESSAGES, SWITCH_OF, bubbleOf, customizedCount, dimReason, isDimmed, type Texts } from "../src/components/admin/whatsapp/messages/messages-model";

const HOUR = 60 * 60 * 1000;
const NOW = new Date("2026-11-02T18:00:00.000Z");
const read = (rel: string): string => readFileSync(rel, "utf8");

function visit(tenant: Partial<ReminderVisit["tenant"]> = {}, overrides: Partial<ReminderVisit> = {}): ReminderVisit {
  return {
    id: "a1", tenantId: "t1", customerPhone: "525500000001", customerName: "Laura Mendoza",
    appointmentDate: new Date(NOW.getTime() + 23 * HOUR),
    createdAt: new Date(NOW.getTime() - 48 * HOUR),
    reminderSentAt: null, confirmationRequestedAt: null, confirmationDeadlineAt: null, timeSetAt: null,
    reminderAttempts: 0, customerConfirmedAt: null, autoReleasedAt: null, externalProvider: null, externalEventId: null,
    productName: "Consulta",
    tenant: {
      name: "Clinica", messageLanguage: "es", reminderLeadMinutes: 24 * 60, confirmationRequired: true,
      timeZone: "America/Mexico_City", confirmationDeadlineMinutes: 120,
      reminderTemplate: null, confirmationTemplate: null, cancellationTemplate: null,
      ...tenant,
    },
    ...overrides,
  };
}

function deps() {
  const calls = { texts: [] as string[], asked: [] as Array<{ deadline: Date | null } | undefined>, released: [] as string[] };
  const d: ReminderDeps = {
    send: async (_v, text) => { calls.texts.push(text); return { success: true }; },
    markSent: async (_v, _now, asked) => void calls.asked.push(asked),
    recordFailure: async () => undefined,
    charge: async () => undefined,
    release: async (v) => { calls.released.push(v.id); return { customerNotified: true }; },
  };
  return { d, calls };
}

test("releasesAtDeadline: needs the confirmation AND the release; a missing flag counts as on", () => {
  assert.equal(releasesAtDeadline({ confirmationRequired: true }), true);
  assert.equal(releasesAtDeadline({ confirmationRequired: true, autoReleaseEnabled: true }), true);
  assert.equal(releasesAtDeadline({ confirmationRequired: true, autoReleaseEnabled: false }), false);
  assert.equal(releasesAtDeadline({ confirmationRequired: false, autoReleaseEnabled: true }), false);
});

test("noticeEnabled: off only when the business turned that one off", () => {
  assert.equal(noticeEnabled(undefined, "moved"), true);
  assert.equal(noticeEnabled({}, "confirmed"), true);
  assert.equal(noticeEnabled({ movedNoticeEnabled: false }, "moved"), false);
  assert.equal(noticeEnabled({ movedNoticeEnabled: false }, "cancelled"), true);
  assert.equal(noticeEnabled({ confirmedNoticeEnabled: null }, "confirmed"), true);
});

test("planVisit: with the release off the request needs time before the visit, not an answer window", () => {
  const apptStart = new Date(NOW.getTime() + 2 * HOUR);
  const base = { apptStart, createdAt: new Date(NOW.getTime() - 5 * 60000), askLeadMinutes: 24 * 60, reminderLeadMinutes: 60, deadlineMinutes: 100, confirmationRequired: true };
  // Booked 5 min ago for a visit in 2 h, deadline 100 min before it: a 25 min window, too small to release.
  assert.equal(planVisit({ ...base }).askAt, null);
  const off = planVisit({ ...base, autoRelease: false });
  assert.notEqual(off.askAt, null);
  assert.equal(off.releaseAt, null);
});

test("the job asks to confirm with no deadline when the release is off, and stores none", async () => {
  const { d, calls } = deps();
  const result = await runReminderBatch([visit({ autoReleaseEnabled: false })], NOW, d, { dryRun: false });
  assert.equal(result.sent, 1);
  assert.match(calls.texts[0], /Responde \*s[ií]\*/i);
  assert.doesNotMatch(calls.texts[0], /antes de las|liberar|cancel/i);
  assert.equal(calls.asked[0]?.deadline, null);
});

test("the job still states and stores a deadline when the release is on (as before)", async () => {
  const { d, calls } = deps();
  await runReminderBatch([visit({ autoReleaseEnabled: true })], NOW, d, { dryRun: false });
  assert.ok(calls.asked[0]?.deadline instanceof Date);
});

test("the job never releases a visit past a stored deadline when the release is off", async () => {
  const overdue = visit({ autoReleaseEnabled: false }, {
    appointmentDate: new Date(NOW.getTime() + HOUR),
    reminderSentAt: new Date(NOW.getTime() - 20 * HOUR),
    confirmationRequestedAt: new Date(NOW.getTime() - 20 * HOUR),
    confirmationDeadlineAt: new Date(NOW.getTime() - HOUR),
  });
  const { d, calls } = deps();
  const result = await runReminderBatch([overdue], NOW, d, { dryRun: false });
  assert.equal(result.released, 0);
  assert.deepEqual(calls.released, []);
  // The same visit with the release on is released.
  const on = await runReminderBatch([{ ...overdue, tenant: { ...overdue.tenant, autoReleaseEnabled: true } }], NOW, d, { dryRun: false });
  assert.equal(on.released, 1);
});

test("the screen: the release text is dimmed with the release off, the deadline sentence leaves the preview", () => {
  const released = MESSAGES.find((m) => m.id === "released")!;
  assert.equal(dimReason(released, { bookingEnabled: true, remindersEnabled: true, releases: false }), "release");
  assert.equal(isDimmed(released, { bookingEnabled: true, remindersEnabled: true, releases: true }), false);
  assert.equal(dimReason(released, { bookingEnabled: true, remindersEnabled: false, releases: false }), "reminders");
  const texts = Object.fromEntries(MESSAGES.flatMap((m) => m.pieces.map((p) => [p.field, null]))) as Texts;
  const request = MESSAGES.find((m) => m.id === "request")!;
  assert.equal(bubbleOf(request, texts, "es", false, { releases: true }).segments.length, 2);
  // The notice stays on screen so nothing seems deleted; it is marked as not sent.
  assert.deepEqual(bubbleOf(request, texts, "es", false, { releases: false }).segments.map((x) => x.off === true), [false, true]);
  // Not asking to confirm: no deadline sentence, but the request stays editable (the "Pedir confirmación" button uses it).
  const plain = bubbleOf(request, texts, "es", false, { asks: false, releases: false });
  assert.deepEqual(plain.segments.filter((x) => !x.off).map((x) => x.field), ["confirmationTemplate"]);
  // The count of customized texts leaves out the sentence that cannot go out.
  const flags = { bookingEnabled: true, remindersEnabled: true };
  assert.equal(customizedCount(texts, flags).total, customizedCount(texts, { ...flags, releases: false }).total + 1);
});

test("Confirmaciones shows a deadline only when the app will release at it (never a stale one)", () => {
  const at = new Date("2026-12-20T10:00:00Z");
  const visit = { confirmationRequestedAt: new Date("2026-12-19T10:00:00Z"), confirmationDeadlineAt: at, reminderSentAt: new Date("2026-12-19T10:00:00Z"), createdAt: new Date("2026-12-18T10:00:00Z"), appointmentDate: new Date("2026-12-21T10:00:00Z") } as unknown as Parameters<typeof queueEntry>[0];
  const base = { confirmationRequired: true, reminderLeadMinutes: 1440 } as unknown as Parameters<typeof queueEntry>[1];
  const on = queueEntry(visit, { ...base, autoReleaseEnabled: true } as typeof base)!;
  const off = queueEntry(visit, { ...base, autoReleaseEnabled: false } as typeof base)!;
  assert.equal(deadlineShown(on, visit), at);
  assert.equal(deadlineShown(off, visit), null);
  assert.equal(off.note, "no_deadline");
});

test("every notice the panel triggers has its switch on the screen", () => {
  assert.deepEqual(SWITCH_OF, {
    completion: "completionMessageEnabled",
    confirmed: "confirmedNoticeEnabled",
    moved: "movedNoticeEnabled",
    cancelled: "cancelledNoticeEnabled",
  });
});

test("wiring: each sender reads its switch, and the bot's reply to SI is never silenced", () => {
  const actions = read("src/lib/reminder-actions.ts");
  for (const kind of ["confirmed", "moved", "cancelled"]) assert.match(actions, new RegExp(`noticeEnabled\\(visit, "${kind}"\\)`));
  assert.match(read("src/app/api/appointments/[id]/route.ts"), /noticeEnabled\(tenant, "confirmed"\)/);
  assert.match(read("src/app/api/apps/whatsapp/confirmations/[id]/route.ts"), /confirmedNoticeEnabled: visit\.tenant\.confirmedNoticeEnabled/);
  assert.doesNotMatch(read("src/app/api/internal/bot/confirm/route.ts"), /NoticeEnabled/);
  const run = read("src/lib/reminder-run.ts");
  assert.match(run, /releasesAtDeadline\(t\)/);
});

test("schema, SQL and settings route agree on the four new switches (default on)", () => {
  const columns = ["autoReleaseEnabled", "confirmedNoticeEnabled", "movedNoticeEnabled", "cancelledNoticeEnabled"];
  const schema = read("prisma/schema.prisma");
  const up = read("prisma/sql/42-customer-texts/up.sql");
  const down = read("prisma/sql/42-customer-texts/down.sql");
  const route = read("src/app/api/tenants/reminders/route.ts");
  for (const column of columns) {
    assert.match(schema, new RegExp(`${column}\\s+Boolean @default\\(true\\)`));
    assert.match(up, new RegExp(`"${column}" BOOLEAN NOT NULL DEFAULT true`));
    assert.ok(down.includes(`"${column}"`));
    assert.ok(route.includes(`${column}: true`) && route.includes(`${column}: z.boolean().optional()`));
  }
});
