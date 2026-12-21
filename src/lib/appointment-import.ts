// src/lib/appointment-import.ts
// Ticket #201: saves the rows a person ticked in the "import from your calendar" table. The server decides: each
// event is re-read and its date, time and duration come from there, never from the screen; every row is checked
// again. A row that changed in the calendar, is invalid or is already there comes back with its reason, and the
// others enter (arch, 30-nov). Nothing is written to the calendar and no message is sent (rules of #189 part 1).
// I/O comes in through `deps`, so the logic is testable without a database or the calendar (like reminder-run).
import type { CreateAppointmentInput, CreateAppointmentResult } from "@/lib/appointments-service";
import { BUSINESS_IMPORT_CONSENT, IMPORT_CHANNEL, importReminderSentAt } from "@/lib/calendar-import-rule";
import { isPlausibleFullName } from "@/lib/full-name";
import { checkRow, sameNameKey, samePhoneOtherName, type CleanRow, type ImportRequest, type ImportRequestRow, type RowProblem } from "@/lib/import-rows";
import { panelMinorsNotice, type MinorsPolicy } from "@/lib/minors-policy";

/** The visit keeps the event's own text as a reference (plan 6.3), cut to the notes limit of the app. */
const NOTES_MAX = 2000;

export type RowOutcome = "ready" | "created" | "already" | "changed" | "invalid" | "failed";
export type RowWarning =
  | "overlap_app"
  | "overlap_calendar"
  | "same_phone_other_name"
  | "known_other_name"
  // #177: soft warnings of the minors policy; a row is never refused for them.
  | "minors_age_unknown"
  | "minors_companion_missing"
  | "minors_not_served";

export interface RowResult {
  readonly eventId: string;
  readonly outcome: RowOutcome;
  readonly problems?: RowProblem[];
  readonly warnings?: RowWarning[];
  /** With "known_other_name": the name already saved in Citas for this phone. Only in this answer, never logged. */
  readonly storedName?: string;
}

export interface ImportCounts {
  /** Visits that enter (preview) or entered (import). */
  readonly visits: number;
  /** Numbers that were not patients of the business before. */
  readonly newPatients: number;
  /** Rows that enter with at least one warning. */
  readonly warnings: number;
  /** Rows that came back (changed, invalid, already there or failed). */
  readonly returned: number;
}

export interface ImportResult {
  readonly rows: RowResult[];
  readonly counts: ImportCounts;
}

export interface ImportCoreContext {
  readonly tenantId: string;
  readonly now: Date;
  readonly reminderLeadMinutes: number;
  /** The business's minors policy (#177). Missing reads as ALLOWED: no warning, no companion. */
  readonly minorsPolicy?: MinorsPolicy;
  /** The business's zone, to count an age or a year of birth with its today (#247). */
  readonly zone?: string;
}

const MINORS_WARNING = {
  age_unknown: "minors_age_unknown",
  companion_missing: "minors_companion_missing",
  minor_not_served: "minors_not_served",
} as const;

/** The minors warning of a row (#177), or none: the same notice the panel shows. */
function minorsWarnings(policy: MinorsPolicy | undefined, row: CleanRow): RowWarning[] {
  const notice = panelMinorsNotice({ policy: policy ?? "ALLOWED", age: row.age, companionName: row.companionName });
  return notice ? [MINORS_WARNING[notice]] : [];
}

export interface ImportCoreDeps {
  /** The event as it is now in the business's main calendar; null when it is gone. Read only. */
  readEvent(eventId: string): Promise<any | null>;
  /** Events of these ids that some visit of the business already links (any status, also deleted). */
  linkedEventIds(eventIds: string[]): Promise<Set<string>>;
  serviceIds(): Promise<ReadonlySet<string>>;
  /** The business's own numbers: profile, connected line and active staff. */
  teamNumbers(): Promise<readonly (string | null)[]>;
  /** The person already saved for this phone (their latest name), or null when the number is new to the business. */
  knownPatient(phoneKey: string): Promise<{ readonly name: string | null } | null>;
  /** Overlap warnings for this hour: an active visit of the app, or another event the table shows. */
  overlapsFor(start: Date, end: Date, eventId: string): Promise<{ app: boolean; calendar: boolean }>;
  /** The patient's account in this business, one per phone (found or created), like the panel's bookings. */
  guestUserId(phoneKey: string, name: string): Promise<string>;
  create(input: CreateAppointmentInput): Promise<CreateAppointmentResult>;
}

interface EventTimes {
  readonly start: Date;
  readonly end: Date;
}

/** The event's hour, or null when it is cancelled, all-day, gone or not what the screen read. */
function unchangedTimes(event: any | null, seen: ImportRequestRow["seen"]): EventTimes | null {
  if (!event || event.status === "cancelled" || !event.start?.dateTime || !event.end?.dateTime) return null;
  const start = Date.parse(event.start.dateTime);
  const end = Date.parse(event.end.dateTime);
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return null;
  const same = event.updated === seen.updated && Date.parse(seen.start) === start && Date.parse(seen.end) === end;
  return same ? { start: new Date(start), end: new Date(end) } : null;
}

function originalText(event: any): string | null {
  const parts = [event.summary, event.description].filter((p): p is string => typeof p === "string" && p.trim() !== "");
  const text = parts.join("\n").trim();
  return text ? text.slice(0, NOTES_MAX) : null;
}

function createInput(ctx: ImportCoreContext, event: any, times: EventTimes, row: CleanRow, userId: string): CreateAppointmentInput {
  const future = row.status === "PENDING";
  return {
    tenantId: ctx.tenantId,
    userId,
    productId: row.productId,
    appointmentDate: times.start,
    durationMinutes: Math.round((times.end.getTime() - times.start.getTime()) / 60_000),
    status: row.status,
    customerName: row.name,
    customerPhone: `+${row.phoneKey}`,
    customerEmail: row.email,
    ...row.ageFacts,
    companionName: row.companionName,
    notes: originalText(event),
    // Never used: an imported visit gets no calendar event (createAppointment stops before the calendar step).
    calendar: { summary: "", description: "" },
    checkConflicts: false,
    // #219 (D1): nobody confirmed it yet; the patient (its reminder asks) or the team does.
    customerConfirmedAt: null,
    whatsappConsentAt: ctx.now,
    whatsappConsentSource: BUSINESS_IMPORT_CONSENT,
    bookingChannel: IMPORT_CHANNEL,
    linkedEvent: { externalProvider: "GOOGLE", externalEventId: event.id },
    // reminderSentAt means a message went out (#219). A visit to come never has it at import: the reminder job sends
    // its reminder, or nothing when it was imported after its reminder moment. A past one keeps today's mark.
    reminderSentAt: future ? null : importReminderSentAt(times.start, ctx.now, ctx.reminderLeadMinutes),
  };
}

interface Checked {
  readonly request: ImportRequestRow;
  /** The calendar could not be read for this row (network, permission): it comes back as failed. */
  readonly readFailed: boolean;
  readonly event: any;
  readonly times: EventTimes | null;
  readonly check: ReturnType<typeof checkRow> | null;
}

async function checkAll(request: ImportRequest, ctx: ImportCoreContext, deps: ImportCoreDeps): Promise<Checked[]> {
  const [serviceIds, teamNumbers] = await Promise.all([deps.serviceIds(), deps.teamNumbers()]);
  const checked: Checked[] = [];
  // One read after the other: a burst of reads could hit the calendar's rate limit and fail good rows.
  for (const row of request.rows) {
    const read = await deps.readEvent(row.eventId).then(
      (event) => ({ event, failed: false }),
      () => ({ event: null, failed: true })
    );
    const times = unchangedTimes(read.event, row.seen);
    const isPast = times ? times.end.getTime() <= ctx.now.getTime() : false;
    const check = times ? checkRow(row, { serviceIds, isPast, teamNumbers, minorsPolicy: ctx.minorsPolicy, now: ctx.now, zone: ctx.zone }) : null;
    checked.push({ request: row, readFailed: read.failed, event: read.event, times, check });
  }
  return checked;
}

function countsOf(results: readonly RowResult[], newPatients: number): ImportCounts {
  const entered = results.filter((r) => r.outcome === "ready" || r.outcome === "created");
  return {
    visits: entered.length,
    newPatients,
    warnings: entered.filter((r) => (r.warnings?.length ?? 0) > 0).length,
    returned: results.length - entered.length,
  };
}

/**
 * The name already saved in Citas for this phone when it is a real full name and differs from the row's (without
 * extra spaces and case). A saved filler name ("Paciente") never warns.
 */
function knownOtherName(known: { readonly name: string | null } | null | undefined, rowName: string): string | null {
  const saved = known?.name?.trim();
  if (!saved || !isPlausibleFullName(saved)) return null;
  return sameNameKey(saved) === sameNameKey(rowName) ? null : saved;
}

/** Checks and, in "import" mode, saves the rows one by one; a bad row never stops the others. */
export async function runImport(request: ImportRequest, ctx: ImportCoreContext, deps: ImportCoreDeps): Promise<ImportResult> {
  const checked = await checkAll(request, ctx, deps);
  const linked = await deps.linkedEventIds(checked.map((c) => c.request.eventId));
  const valid = checked.flatMap((c) => (c.check?.ok ? [{ eventId: c.request.eventId, phoneKey: c.check.row.phoneKey, name: c.check.row.name }] : []));
  const otherName = samePhoneOtherName(valid);
  const userIds = new Map<string, Promise<string>>();
  const knownByPhone = new Map<string, Promise<{ readonly name: string | null } | null>>();
  const results: RowResult[] = [];

  // In order, one by one: the person of a number is resolved once, and two rows of one number never race.
  for (const item of checked) {
    const eventId = item.request.eventId;
    if (item.readFailed) {
      results.push({ eventId, outcome: "failed" });
      continue;
    }
    if (!item.times || !item.check) {
      results.push({ eventId, outcome: "changed" });
      continue;
    }
    if (linked.has(eventId)) {
      results.push({ eventId, outcome: "already" });
      continue;
    }
    if (!item.check.ok) {
      results.push({ eventId, outcome: "invalid", problems: item.check.problems });
      continue;
    }
    const row = item.check.row;
    const overlap = await deps.overlapsFor(item.times.start, item.times.end, eventId);
    // Read before this row is saved, so a number new to the business counts as new.
    if (!knownByPhone.has(row.phoneKey)) knownByPhone.set(row.phoneKey, deps.knownPatient(row.phoneKey));
    const stored = knownOtherName(await knownByPhone.get(row.phoneKey), row.name);
    const warnings: RowWarning[] = [
      ...(overlap.app ? (["overlap_app"] as const) : []),
      ...(overlap.calendar ? (["overlap_calendar"] as const) : []),
      ...(otherName.has(eventId) ? (["same_phone_other_name"] as const) : []),
      ...(stored ? (["known_other_name"] as const) : []),
      ...minorsWarnings(ctx.minorsPolicy, row),
    ];
    const withWarnings = warnings.length > 0 ? { warnings, ...(stored ? { storedName: stored } : {}) } : {};

    if (request.mode === "preview") {
      results.push({ eventId, outcome: "ready", ...withWarnings });
      continue;
    }
    try {
      if (!userIds.has(row.phoneKey)) userIds.set(row.phoneKey, deps.guestUserId(row.phoneKey, row.name));
      const userId = await (userIds.get(row.phoneKey) as Promise<string>);
      const created = await deps.create(createInput(ctx, item.event, item.times, row, userId));
      results.push({ eventId, outcome: created.ok ? "created" : "already", ...(created.ok ? withWarnings : {}) });
    } catch (error) {
      console.error("[import] could not save a row", error instanceof Error ? error.name : "error");
      results.push({ eventId, outcome: "failed" });
    }
  }

  const enteredPhones = new Set(
    checked.flatMap((c, i) => {
      const outcome = results[i].outcome;
      return c.check?.ok && (outcome === "ready" || outcome === "created") ? [c.check.row.phoneKey] : [];
    })
  );
  const known = await Promise.all(Array.from(enteredPhones).map((key) => knownByPhone.get(key) ?? deps.knownPatient(key)));
  return { rows: results, counts: countsOf(results, known.filter((k) => k === null).length) };
}
