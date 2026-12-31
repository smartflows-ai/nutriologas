// Every combination of settings, origin, booking moment and answer, with the job running every 15 minutes, as n8n
// runs it. Checked on each: what must never happen to a visit.
// Run: npx tsx --test tests/confirmation-flow-matrix.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { runReminderBatch, type ReminderDeps, type ReminderVisit } from "../src/lib/reminder-run";

const MIN = 60_000;
const TICK = 15 * MIN;

interface Case {
  start: string;
  askLead: number;
  reminderLead: number;
  deadline: number;
  confirmation: boolean;
  release: boolean;
  imported: boolean;
  reminderOn: boolean;
  /** Minutes before the visit at which it was booked. */
  booked: number;
  /** Minutes before the visit at which the customer (or the team) confirms; null: never. */
  confirms: number | null;
  quiet: boolean;
  enforceWithoutConsent: boolean;
}

interface Event {
  kind: "ask" | "reminder" | "release";
  at: number;
  text: string;
  deadline: number | null;
}

const AXES = {
  start: ["2026-11-10T18:00:00.000Z", "2026-11-10T14:30:00.000Z"], // 12:00 and 08:30 in Mexico City
  askLead: [4320, 1440, 240],
  reminderLead: [1440, 120, 30],
  deadline: [1440, 180, 60],
  confirmation: [true, false],
  release: [true, false],
  imported: [false, true],
  reminderOn: [true, false],
  booked: [10_000, 600, 200, 100, 20],
  confirms: [null, 5000, 1000, 100],
  quiet: [false, true],
  enforceWithoutConsent: [false, true],
} as const;

function cases(): Case[] {
  const all = Object.entries(AXES).reduce<Record<string, unknown>[]>(
    (partials, [key, values]) => partials.flatMap((partial) => (values as readonly unknown[]).map((value) => ({ ...partial, [key]: value }))),
    [{}],
  );
  // Only what the settings screen accepts (src/lib/reminder-timing-rules.ts).
  return (all as unknown as Case[]).filter(
    (c) => !c.confirmation || ((!c.reminderOn || c.askLead - c.reminderLead >= 30) && (!c.release || c.askLead - c.deadline >= 30)),
  );
}

async function play(c: Case): Promise<{ events: Event[]; visit: ReminderVisit; confirmedAt: number | null }> {
  const start = new Date(c.start).getTime();
  const createdAt = start - c.booked * MIN;
  const events: Event[] = [];
  const visit: ReminderVisit = {
    id: "v",
    tenantId: "t",
    customerPhone: "525550001111",
    customerName: "Ana",
    appointmentDate: new Date(start),
    createdAt: new Date(createdAt),
    reminderSentAt: null,
    reminderAttempts: 0,
    customerConfirmedAt: null,
    autoReleasedAt: null,
    confirmationRequestedAt: null,
    confirmationDeadlineAt: null,
    timeSetAt: null,
    externalProvider: null,
    externalEventId: null,
    bookingChannel: c.imported ? "IMPORT" : "WHATSAPP",
    productName: "Servicio",
    tenant: {
      name: "Negocio",
      messageLanguage: "es",
      timeZone: "America/Mexico_City",
      reminderLeadMinutes: c.reminderLead,
      visitReminderEnabled: c.reminderOn,
      confirmationLeadMinutes: c.askLead,
      confirmationRequired: c.confirmation,
      autoReleaseEnabled: c.release,
      confirmationDeadlineMinutes: c.deadline,
      reminderTemplate: null,
      confirmationTemplate: null,
      deadlineNoticeTemplate: "LIBERA a las [Hora límite].",
      cancellationTemplate: null,
      quietHoursStartMin: c.quiet ? 21 * 60 : 0,
      quietHoursEndMin: c.quiet ? 8 * 60 : 0,
      messagingPolicyMode: c.enforceWithoutConsent ? "ENFORCE" : "SHADOW",
      messagingEnforcedAt: c.enforceWithoutConsent ? new Date(0) : null,
    },
  };
  let now = createdAt;
  let confirmedAt: number | null = null;
  const deps: ReminderDeps = {
    send: async (_v, text, kind) => {
      events.push({ kind, at: now, text, deadline: null });
      return { success: true };
    },
    markSent: async (_v, at, asked) => {
      if (!asked) {
        visit.reminderSentAt = at;
        return;
      }
      visit.confirmationRequestedAt = at;
      visit.confirmationDeadlineAt = asked.deadline;
      events[events.length - 1].deadline = asked.deadline?.getTime() ?? null;
    },
    recordFailure: async () => undefined,
    charge: async () => undefined,
    release: async (_v, at) => {
      visit.autoReleasedAt = at;
      events.push({ kind: "release", at: at.getTime(), text: "", deadline: null });
      return { customerNotified: true };
    },
  };
  // Ticks on the quarter hour, from the booking until an hour after the visit.
  for (now = Math.ceil(createdAt / TICK) * TICK; now <= start + 60 * MIN; now += TICK) {
    if (c.confirms !== null && confirmedAt === null && !visit.autoReleasedAt && now >= Math.max(createdAt, start - c.confirms * MIN)) {
      confirmedAt = now;
      visit.customerConfirmedAt = new Date(now);
    }
    if (visit.autoReleasedAt || now >= start) break;
    await runReminderBatch([visit], new Date(now), deps, { dryRun: false });
  }
  return { events, visit, confirmedAt };
}

test("no combination releases, repeats or misorders a message", async () => {
  let total = 0;
  const seen = { asked: 0, deadline: 0, reminded: 0, released: 0, both: 0 };
  for (const c of cases()) {
    total++;
    const { events, confirmedAt } = await play(c);
    const label = `${JSON.stringify(c)} ${JSON.stringify(events.map((e) => [e.kind, (new Date(c.start).getTime() - e.at) / MIN]))}`;
    const start = new Date(c.start).getTime();
    const asks = events.filter((e) => e.kind === "ask");
    const reminders = events.filter((e) => e.kind === "reminder");
    const releases = events.filter((e) => e.kind === "release");

    assert.ok(asks.length <= 1 && reminders.length <= 1 && releases.length <= 1, `repeated: ${label}`);
    assert.ok(events.every((e) => e.at < start), `after the visit: ${label}`);
    if (!c.reminderOn) assert.equal(reminders.length, 0, `reminder that is off: ${label}`);
    if (c.enforceWithoutConsent) assert.equal(events.length, 0, `without consent: ${label}`);
    if (!c.confirmation) assert.equal(asks.length + releases.length, 0, `asked with confirmation off: ${label}`);
    for (const ask of asks) {
      // The release is stated if and only if the visit can really be released.
      assert.equal(ask.text.includes("LIBERA"), ask.deadline !== null, `notice without deadline or the reverse: ${label}`);
      if (ask.deadline !== null) {
        assert.ok(c.release && !c.imported, `deadline where nothing releases: ${label}`);
        assert.ok(ask.deadline - ask.at >= 15 * MIN, `no time to answer: ${label}`);
      }
      assert.ok(confirmedAt === null || confirmedAt > ask.at, `asked a confirmed visit: ${label}`);
    }
    for (const reminder of reminders) assert.ok(!reminder.text.includes("LIBERA"), `reminder with notice: ${label}`);
    if (asks.length && reminders.length) assert.ok(reminders[0].at - asks[0].at >= 30 * MIN, `two in a row or misordered: ${label}`);
    for (const release of releases) {
      const told = asks[0]?.deadline;
      assert.ok(told != null && release.at >= told, `released without telling: ${label}`);
      assert.ok(confirmedAt === null, `released a confirmed visit: ${label}`);
      assert.equal(reminders.filter((r) => r.at >= release.at).length, 0, `reminded after release: ${label}`);
    }
    // A visit told of the release and never answered is released.
    if (asks[0]?.deadline != null && confirmedAt === null) assert.equal(releases.length, 1, `not released: ${label}`);

    if (asks.length) seen.asked++;
    if (asks[0]?.deadline != null) seen.deadline++;
    if (reminders.length) seen.reminded++;
    if (releases.length) seen.released++;
    if (asks.length && reminders.length) seen.both++;
  }
  console.log(`cases: ${total}`, seen);
  assert.ok(Object.values(seen).every((n) => n > 0), JSON.stringify(seen));
});
