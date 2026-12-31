// The request to confirm and the reminder are two messages, each at its own time.
// Run: npx tsx --test tests/confirmation-two-messages.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { effectiveTiming, planVisit } from "../src/lib/reminders";
import { confirmationRequestText } from "../src/lib/visit-messages";
import { runReminderBatch, type ReminderDeps, type ReminderVisit } from "../src/lib/reminder-run";

const MIN = 60_000;
const HOUR = 60 * MIN;
const START = new Date("2026-11-10T18:00:00.000Z"); // 12:00 in Mexico City
const before = (minutes: number) => new Date(START.getTime() - minutes * MIN);

// ── Timing ──

test("a business that never saved the request time keeps it where its single message was", () => {
  const derived = (reminderLeadMinutes: number) =>
    effectiveTiming({ confirmationRequired: true, confirmationLeadMinutes: null, reminderLeadMinutes });
  assert.deepEqual(derived(1440), { confirmationLeadMinutes: 1440, reminderLeadMinutes: 120 });
  assert.deepEqual(derived(240), { confirmationLeadMinutes: 240, reminderLeadMinutes: 120 });
  assert.deepEqual(derived(210), { confirmationLeadMinutes: 210, reminderLeadMinutes: 90 });
  assert.deepEqual(derived(90), { confirmationLeadMinutes: 90, reminderLeadMinutes: 30 });
  assert.deepEqual(derived(60), { confirmationLeadMinutes: 60, reminderLeadMinutes: 30 });
});

test("saved times are used as they are", () => {
  assert.deepEqual(effectiveTiming({ confirmationRequired: true, confirmationLeadMinutes: 4320, reminderLeadMinutes: 180 }), {
    confirmationLeadMinutes: 4320,
    reminderLeadMinutes: 180,
  });
});

test("without confirmation the reminder stays where it was", () => {
  assert.equal(effectiveTiming({ confirmationRequired: false, confirmationLeadMinutes: null, reminderLeadMinutes: 1440 }).reminderLeadMinutes, 1440);
});

// ── Plan of one visit ──

const PLAN = {
  apptStart: START,
  createdAt: before(10_000),
  askLeadMinutes: 1440,
  reminderLeadMinutes: 120,
  deadlineMinutes: 180,
  confirmationRequired: true,
  autoRelease: true,
};

test("request first, reminder later, release at the deadline", () => {
  assert.deepEqual(planVisit(PLAN), { askAt: before(1440), releaseAt: before(180), remindAt: before(120) });
});

test("booked after the request time: the request goes at once", () => {
  assert.deepEqual(planVisit({ ...PLAN, createdAt: before(600) }).askAt, before(600));
});

test("booked with no time left to answer: only the reminder", () => {
  const plan = planVisit({ ...PLAN, createdAt: before(200) });
  assert.equal(plan.askAt, null);
  assert.deepEqual(plan.remindAt, before(120));
});

test("booked after the reminder time with no time to answer: nothing", () => {
  assert.deepEqual(planVisit({ ...PLAN, createdAt: before(60) }), { askAt: null, releaseAt: null, remindAt: null });
});

test("release off: the request needs only time before the visit", () => {
  const plan = planVisit({ ...PLAN, createdAt: before(60), autoRelease: false });
  assert.deepEqual(plan, { askAt: before(60), releaseAt: null, remindAt: null });
});

// ── The job, message by message ──

const tenant: ReminderVisit["tenant"] = {
  name: "Negocio",
  messageLanguage: "es",
  reminderLeadMinutes: 120,
  confirmationLeadMinutes: 1440,
  confirmationRequired: true,
  autoReleaseEnabled: true,
  confirmationDeadlineMinutes: 180,
  timeZone: "America/Mexico_City",
  reminderTemplate: null,
  confirmationTemplate: null,
  cancellationTemplate: null,
  quietHoursStartMin: 0,
  quietHoursEndMin: 0,
};

const fresh = (over: Partial<ReminderVisit> = {}, settings: Partial<ReminderVisit["tenant"]> = {}): ReminderVisit => ({
  id: "v1",
  tenantId: "t1",
  customerPhone: "525500000001",
  customerName: "Ana Torres",
  appointmentDate: START,
  createdAt: before(10_000),
  timeSetAt: null,
  reminderSentAt: null,
  reminderAttempts: 0,
  customerConfirmedAt: null,
  autoReleasedAt: null,
  confirmationRequestedAt: null,
  confirmationDeadlineAt: null,
  externalProvider: null,
  externalEventId: null,
  productName: "Consulta",
  ...over,
  tenant: { ...tenant, ...settings },
});

interface Sent {
  kind: "ask" | "reminder";
  text: string;
  at: Date;
}

/** Runs the job every 15 minutes up to the visit, keeping the marks, and confirms at `confirmAt`. */
async function play(start: ReminderVisit, options: { from?: number; confirmAt?: number } = {}) {
  let v = start;
  const sent: Sent[] = [];
  let releasedAt: Date | null = null;
  for (let left = options.from ?? 2880; left >= 0; left -= 15) {
    const now = before(left);
    if (now < v.createdAt) continue;
    if (options.confirmAt !== undefined && left <= options.confirmAt && !v.customerConfirmedAt && !releasedAt) {
      v = { ...v, customerConfirmedAt: before(options.confirmAt) };
    }
    if (releasedAt) continue;
    const deps: ReminderDeps = {
      send: async (_visit, text, kind) => (sent.push({ kind, text, at: now }), { success: true }),
      markSent: async (_visit, at, asked) => {
        v = asked
          ? { ...v, confirmationRequestedAt: at, confirmationDeadlineAt: asked.deadline }
          : { ...v, reminderSentAt: at };
      },
      recordFailure: async () => undefined,
      charge: async () => undefined,
      release: async () => ((releasedAt = now), { customerNotified: true }),
    };
    await runReminderBatch([v], now, deps, { dryRun: false });
  }
  return { sent, kinds: sent.map((s) => s.kind), releasedAt: releasedAt as Date | null, visit: v };
}

const LEGEND = /se cancelará/;

test("confirmed: request, then the reminder at its own time, never released", async () => {
  const r = await play(fresh(), { confirmAt: 600 });
  assert.deepEqual(r.kinds, ["ask", "reminder"]);
  assert.deepEqual(r.sent[0].at, before(1440));
  assert.deepEqual(r.sent[1].at, before(120));
  assert.equal(r.releasedAt, null);
  assert.match(r.sent[0].text, /Responde \*SI\*/);
  assert.match(r.sent[0].text, /Consulta/);
  assert.match(r.sent[0].text, LEGEND);
  assert.doesNotMatch(r.sent[1].text, /Responde \*SI\*/);
  assert.doesNotMatch(r.sent[1].text, LEGEND);
});

test("not confirmed with the release on: released at the deadline and never reminded", async () => {
  const r = await play(fresh());
  assert.deepEqual(r.kinds, ["ask"]);
  assert.deepEqual(r.releasedAt, before(180));
});

test("not confirmed with the release off: no legend, not released, still reminded", async () => {
  const r = await play(fresh({}, { autoReleaseEnabled: false }));
  assert.deepEqual(r.kinds, ["ask", "reminder"]);
  assert.doesNotMatch(r.sent[0].text, LEGEND);
  assert.equal(r.releasedAt, null);
});

test("a reminder earlier than the deadline waits while the answer is still open", async () => {
  const r = await play(fresh({}, { reminderLeadMinutes: 240 }));
  assert.deepEqual(r.kinds, ["ask"]);
  assert.deepEqual(r.releasedAt, before(180));
});

test("confirmed after the reminder time: no reminder", async () => {
  const r = await play(fresh({}, { reminderLeadMinutes: 240 }), { confirmAt: 200 });
  assert.deepEqual(r.kinds, ["ask"]);
});

test("confirmed before the request time: only the reminder", async () => {
  const r = await play(fresh(), { confirmAt: 2000 });
  assert.deepEqual(r.kinds, ["reminder"]);
});

test("confirmation off: only the reminder, without request or legend", async () => {
  const r = await play(fresh({}, { confirmationRequired: false }));
  assert.deepEqual(r.kinds, ["reminder"]);
  assert.doesNotMatch(r.sent[0].text, LEGEND);
});

test("never two messages in a row: a request right before the reminder time replaces it", async () => {
  const r = await play(fresh({ createdAt: before(135) }, { autoReleaseEnabled: false }));
  assert.deepEqual(r.kinds, ["ask"]);
});

test("a request already sent by hand is not sent again, and the reminder follows", async () => {
  const r = await play(fresh({ confirmationRequestedAt: before(2000) }));
  assert.deepEqual(r.kinds, ["reminder"]);
});

test("a visit that already got the single message of before gets nothing else", async () => {
  const r = await play(fresh({ reminderSentAt: before(1440) }));
  assert.deepEqual(r.kinds, []);
});

test("an imported visit is asked softly, reminded and never released", async () => {
  const r = await play(fresh({ bookingChannel: "IMPORT" }));
  assert.deepEqual(r.kinds, ["ask", "reminder"]);
  assert.doesNotMatch(r.sent[0].text, LEGEND);
  assert.equal(r.releasedAt, null);
});

test("the business's own short request gets the visit's details above it", async () => {
  const r = await play(fresh({}, { confirmationTemplate: "Por favor responde SI para confirmar." }), { from: 1440 });
  assert.match(r.sent[0].text, /Consulta[\s\S]*Por favor responde SI para confirmar\./);
});

test("a request that already names the visit is sent as the whole message", async () => {
  const own = "Hola [Nombre], responde SI para confirmar tu [Servicio] del [Fecha] a las [Hora].";
  const r = await play(fresh({}, { confirmationTemplate: own, autoReleaseEnabled: false }), { from: 1440 });
  assert.ok(r.sent[0].text.startsWith("Hola Ana, responde SI para confirmar tu Consulta"));
  assert.doesNotMatch(r.sent[0].text, /\*Servicio:\*/);
});

test("a deadline on another day than the visit is written with its day", () => {
  const visit = { tenantId: "t", productName: "Consulta", appointmentDate: START, customerName: "Ana" };
  const t = { name: "Negocio", messageLanguage: "es", timeZone: "America/Mexico_City" };
  assert.match(confirmationRequestText(visit, t, before(180)), /antes de las 09:00 a\.m\., se cancelar/);
  assert.match(confirmationRequestText(visit, t, before(1440)), /antes de las 12:00 p\.m\. del lunes, 9 de noviembre, se cancelar/);
});

test("reminder off: no reminder is planned and the request still goes", () => {
  assert.deepEqual(planVisit({ ...PLAN, reminderEnabled: false }), { askAt: before(1440), releaseAt: before(180), remindAt: null });
  // Booked with too little time to answer: nothing at all, instead of the reminder.
  assert.deepEqual(planVisit({ ...PLAN, createdAt: before(200), reminderEnabled: false }), { askAt: null, releaseAt: null, remindAt: null });
});
