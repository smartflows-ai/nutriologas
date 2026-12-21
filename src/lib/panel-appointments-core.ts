// src/lib/panel-appointments-core.ts
// What happens when the owner or staff creates, edits or reopens a visit from /admin/citas (ticket #103).
// No I/O here: every database and calendar call comes in through PanelDeps, so the behavior is tested without
// either (tests/panel-appointments-core.test.ts). The HTTP adapter with the real calls is panel-appointments.ts.
// Rules (who is checked, which fields, what the calendar needs) live in appointment-admin-rules.ts.
import type { AppProvider, AppointmentStatus, BusinessVertical, ServiceModes } from "@prisma/client";
import {
  calendarEffectOf,
  isEditableStatus,
  parsePanelCreate,
  parsePanelEdit,
  reopenPlanFor,
  scheduleChecksFor,
  type CalendarFields,
} from "@/lib/appointment-admin-rules";
import { buildCalendarText } from "@/lib/appointment-calendar-text";
import type { SlotConflict } from "@/lib/slot-capacity";
import { calendarStateOf, isImported, type CalendarState } from "@/lib/calendar-import-rule";
import type { ReopenEventOutcome } from "@/lib/calendar-cancel-sync-core";
import type { ImportMoveResult } from "@/lib/calendar-import-move";
import { isBookableByTeam } from "@/lib/bookable";
import { parseBusinessHours, slotWithinHours, type BusinessHours } from "@/lib/business-hours";
import { NO_AGE, safeAgeOf, storedAgeFrom, type StoredAge } from "@/lib/age-account";
import { clinicDateKeyOf, clinicTimeOf, DEFAULT_TIME_ZONE, isValidTimeZone } from "@/lib/clinic-time";
import { effectiveModes, isSyntheticEmail, referralOf, resolveModality, type Modality } from "@/lib/patient-intake";
import { omitClinicalNotes } from "@/lib/permissions";
import { patientKeyOf } from "@/lib/patient-key";
import { cleanPetName } from "@/lib/pets";
import { omitReminderError } from "@/lib/reminder-state";
import { getVerticalProfile } from "@/lib/vertical-profile";
import { DEFAULT_SERVICE_DURATION } from "@/lib/duration-units";
import {
  cleanCompanionName,
  isMinor,
  isRefusedCompanion,
  minorsPolicyOf,
  panelMinorsNotice,
  storedCompanionName,
  type MinorsInput,
  type MinorsPolicy,
} from "@/lib/minors-policy";

const PANEL_FALLBACK_REASON = "Cita agendada desde el panel";

// ── Shapes ───────────────────────────────────────────────────────────────────

/** What a handler answers; the adapter turns it into an HTTP response. */
export interface PanelResult {
  readonly status: number;
  readonly body: Record<string, unknown>;
}

export interface PanelTenant {
  readonly id: string;
  readonly vertical: BusinessVertical;
  readonly isBookingEnabled: boolean;
  readonly businessHours: unknown;
  /** The business time zone (IANA, ticket #111); a bad value falls back to the default. */
  readonly timeZone: string;
  readonly serviceModes: ServiceModes;
  /** Whether the business books minors (#177); the panel only warns. Missing reads as ALLOWED. */
  readonly minorsPolicy?: MinorsPolicy | null;
  readonly hasPhysicalLocation: boolean;
  readonly address: string | null;
}

export interface PanelProduct {
  readonly id: string;
  readonly name: string;
  readonly durationMinutes: number | null;
  readonly itemType: string;
  readonly requiresBooking: boolean;
  readonly visitModes: ServiceModes | null;
}

/** The fields of a visit these handlers read. Real rows carry more; they are passed through untouched. */
export interface VisitRow {
  readonly id: string;
  readonly status: AppointmentStatus | string;
  readonly appointmentDate: Date;
  readonly durationMinutes: number;
  readonly productId: string;
  readonly patientKey?: string | null;
  readonly customerName: string | null;
  readonly customerPhone: string | null;
  readonly customerEmail: string | null;
  readonly customerAge: number | null;
  /** #247: a birth year said instead of an age, and when customerAge was said. */
  readonly customerBirthYear?: number | null;
  readonly customerAgeStatedOn?: Date | null;
  readonly companionName?: string | null;
  readonly notes: string | null;
  readonly modality: Modality | null;
  readonly petId: string | null;
  readonly externalProvider: AppProvider | null;
  readonly externalEventId: string | null;
  /** WHATSAPP, WEB, PANEL or IMPORT; an imported visit is never written to the calendar (#189). */
  readonly bookingChannel: string | null;
  readonly internalNotes?: string | null;
  /** When the visit was stored; for an imported visit, when it was imported (the move rule reads it). */
  readonly createdAt?: Date;
}

export interface FreeSlotRef {
  readonly date: string;
  readonly time: string;
  readonly iso: string;
}

export interface CreateVisitInput {
  readonly tenantId: string;
  readonly userId: string;
  readonly productId: string;
  readonly appointmentDate: Date;
  readonly durationMinutes: number;
  readonly status: "PENDING" | "CONFIRMED";
  readonly customerConfirmedAt: Date | null;
  readonly customerName: string;
  readonly customerPhone: string;
  readonly customerEmail: string | null;
  readonly customerAge: number | null;
  readonly customerBirthYear: number | null;
  readonly customerAgeStatedOn: Date | null;
  readonly companionName: string | null;
  readonly modality: Modality;
  readonly notes: string | null;
  readonly petName: string | null;
  readonly petSpecies: string | null;
  readonly referredByKey: string | null;
  readonly referredByName: string | null;
  readonly checkConflicts: boolean;
  readonly bookingChannel: "PANEL";
  /** Staff ticked "the patient agreed to receive WhatsApp" when booking (strict consent). */
  readonly whatsappConsentAt: Date | null;
  readonly whatsappConsentSource: "PANEL_STAFF" | null;
  readonly calendar: { summary: string; description: string; attendeeEmail: string; location: string | null };
}

export interface VisitChanges {
  readonly productId?: string;
  readonly durationMinutes?: number;
  readonly appointmentDate?: Date;
  readonly customerName?: string;
  /** #247: the three age facts always travel together (an age with its date, or a year, or none). */
  readonly customerAge?: number | null;
  readonly customerBirthYear?: number | null;
  readonly customerAgeStatedOn?: Date | null;
  readonly companionName?: string | null;
  readonly customerEmail?: string | null;
  readonly modality?: Modality | null;
  readonly notes?: string | null;
}

export interface EventDetails {
  readonly summary: string;
  readonly description: string;
  readonly start: Date;
  readonly end: Date;
  readonly attendeeEmail: string;
  readonly modality: Modality | null;
  readonly location: string | null;
}

type Write = { ok: true; appointment: VisitRow } | { ok: false; reason: "slot_unavailable" | "not_found"; conflict?: SlotConflict };

export interface PanelDeps {
  /** A product of this business, not deleted; `activeOnly` also requires it to be visible (the panel never asks for it). */
  findProduct(tenantId: string, productId: string, options: { activeOnly: boolean }): Promise<PanelProduct | null>;
  /** The guest account of a phone (created once). A panel visit never links to an account by email (2026-11-14). */
  guestUserId(tenantId: string, phone: string, name: string): Promise<string>;
  knownPatientName(tenantId: string, phone: string): Promise<string | null>;
  /** The age facts of the patient's latest visit, copied to a new visit that says none (#247); optional for older fakes. */
  knownPatientAge?(tenantId: string, phone: string): Promise<StoredAge | null>;
  createVisit(input: CreateVisitInput): Promise<{ ok: true; appointment: VisitRow } | { ok: false; conflict?: SlotConflict }>;
  updateVisit(tenantId: string, visit: VisitRow, changes: VisitChanges, checkConflicts: boolean): Promise<Write>;
  reopenVisit(tenantId: string, visit: VisitRow, toStatus: AppointmentStatus, now: Date): Promise<Write>;
  hasCalendar(tenantId: string): Promise<boolean>;
  /**
   * Moves the event and/or changes its text; false when a connected calendar could not be updated. With `onlyIfMoved`
   * (the edit changes only the time or the length, #245 D7) the event is read first and nothing is written to Google
   * when it is already at the new time; a failed read writes as before.
   */
  updateEvent(
    tenantId: string,
    visit: VisitRow,
    range: { start: Date; end: Date },
    text: { summary: string; description: string },
    options?: { onlyIfMoved: boolean },
  ): Promise<boolean>;
  /**
   * Reopen with the cancel setting (P12): undoes our paint and invites the patient of a native visit again. "gone"
   * clears an imported visit's link; a native visit then gets a new event as before.
   */
  reopenEvent(tenantId: string, visit: VisitRow): Promise<ReopenEventOutcome>;
  /** An imported visit moved: its event follows, only the time (plan importadas-mover-google, part 1 v14). */
  moveImportedEvent(tenantId: string, before: VisitRow, after: VisitRow): Promise<ImportMoveResult>;
  /** Removes the event (if any) and creates a new one; null when either step failed. */
  replaceEvent(tenantId: string, visit: VisitRow, event: EventDetails): Promise<VisitRow | null>;
  reloadVisit(tenantId: string, id: string): Promise<VisitRow | null>;
  freeSlots(input: {
    tenantId: string;
    zone: string;
    hours: BusinessHours;
    durationMinutes: number;
    productId?: string;
    patientKey?: string | null;
    target: Date;
    now: Date;
    exclude?: { appointmentId: string; externalEventId: string | null };
  }): Promise<readonly FreeSlotRef[]>;
  petName(petId: string): Promise<string | null>;
  editTenant(tenantId: string): Promise<PanelTenant | null>;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/** The stored zone when valid, the default otherwise (same rule as tenant-time-zone.ts, kept here free of server code). */
function usableTimeZone(zone: string | null | undefined): string {
  return isValidTimeZone(zone) ? zone : DEFAULT_TIME_ZONE;
}

const fail = (status: number, error: string, extra: Record<string, unknown> = {}): PanelResult => ({
  status,
  body: { ...extra, error },
});

function endOf(start: Date, minutes: number): Date {
  return new Date(start.getTime() + minutes * 60_000);
}

/** True when the visit ends on the business day it starts (an end at midnight sharp still belongs to that day). */
export function endsSameDay(start: Date, minutes: number, zone: string): boolean {
  return clinicDateKeyOf(new Date(endOf(start, minutes).getTime() - 1), zone) === clinicDateKeyOf(start, zone);
}

function withinHours(hours: BusinessHours, start: Date, minutes: number, zone: string): boolean {
  return slotWithinHours(hours, clinicDateKeyOf(start, zone), clinicTimeOf(start, zone), minutes);
}

function attendeeOf(email: string | null): string {
  // No email (or the placeholder login of a patient who gave none) means no invitation.
  return email && !isSyntheticEmail(email) ? email : "";
}

function visitBody(role: string, visit: VisitRow, calendarSynced: boolean, calendarNote?: "calendar_changed"): Record<string, unknown> {
  // "imported": the visit copies an event of the business (#189); only a move writes its time (plan v14, part 1).
  const calendarState: CalendarState = isImported(visit) ? "imported" : calendarSynced ? "synced" : "not_synced";
  return {
    ...omitClinicalNotes(role, omitReminderError(visit as VisitRow & { reminderLastError?: unknown })),
    calendarSynced,
    calendarState,
    ...(calendarNote ? { calendarNote } : {}),
  };
}

/** A taken or out-of-hours time always comes back with the nearest free times (D10). */
async function slotRefused(
  deps: PanelDeps,
  code: "slot_unavailable" | "outside_business_hours",
  status: number,
  ctx: Parameters<PanelDeps["freeSlots"]>[0],
  conflict?: SlotConflict
): Promise<PanelResult> {
  const reason = conflict ? CONFLICT_CODE[conflict] : code;
  return fail(status, reason, { alternatives: await deps.freeSlots(ctx) });
}

/** Each reason a time can be taken has its own message (es and en, apiErrors). */
const CONFLICT_CODE: Record<SlotConflict, "slot_unavailable" | "slot_calendar_busy" | "slot_same_patient" | "slot_space_full"> = {
  exclusive_busy: "slot_unavailable",
  calendar_event: "slot_calendar_busy",
  same_patient: "slot_same_patient",
  space_full: "slot_space_full",
};

/** A connected calendar that holds no event for an active visit means the calendar step failed. */
async function calendarSyncedFor(deps: PanelDeps, tenantId: string, visit: VisitRow): Promise<boolean> {
  if (isImported(visit)) return true;
  return calendarStateOf(visit, await deps.hasCalendar(tenantId)) === "synced";
}

/** The calendar event a visit gets when it is made again (#245, D6): the same text, guest and place as a rebuilt one. */
export function eventDetailsOf(
  visit: VisitRow,
  serviceName: string,
  petName: string | null,
  tenant: Pick<PanelTenant, "hasPhysicalLocation" | "address">,
): EventDetails {
  return {
    ...textFor(visit, serviceName, petName),
    start: visit.appointmentDate,
    end: endOf(visit.appointmentDate, visit.durationMinutes),
    attendeeEmail: attendeeOf(visit.customerEmail),
    modality: visit.modality,
    location: tenant.hasPhysicalLocation ? tenant.address : null,
  };
}

function textFor(visit: VisitRow, serviceName: string, petName: string | null) {
  return buildCalendarText({
    serviceName,
    customerName: visit.customerName,
    petName,
    reason: visit.notes,
    fallbackReason: PANEL_FALLBACK_REASON,
    phone: visit.customerPhone,
    age: visit.customerBirthYear ? null : visit.customerAge,
    birthYear: visit.customerBirthYear ?? null,
    modality: visit.modality,
  });
}

// ── Create ───────────────────────────────────────────────────────────────────

export async function createCore(
  input: { role: string; tenant: PanelTenant; body: unknown; now: Date },
  deps: PanelDeps
): Promise<PanelResult> {
  const { role, tenant, now } = input;
  const parsed = parsePanelCreate(input.body, now);
  if (!parsed.ok) return fail(400, parsed.error);
  const d = parsed.data;

  const product = await deps.findProduct(tenant.id, d.productId, { activeOnly: false });
  if (!product) return fail(404, "product_not_found");
  if (!isBookableByTeam(product, tenant)) return fail(400, "not_bookable");

  const { usesPets } = getVerticalProfile(tenant.vertical, tenant.isBookingEnabled);
  const pet = usesPets ? cleanPetName(d.petName) : "";
  if (usesPets && !pet) return fail(400, "pet_required");

  const modality = resolveModality(tenant.serviceModes, d.modality, product.visitModes);
  if (!modality.ok) return fail(400, modality.error);

  const duration = product.durationMinutes || DEFAULT_SERVICE_DURATION;
  const hours = parseBusinessHours(tenant.businessHours);
  const checks = scheduleChecksFor(role, d.override);
  const zone = usableTimeZone(tenant.timeZone);
  const slot = { tenantId: tenant.id, zone, hours, durationMinutes: duration, productId: product.id, patientKey: patientKeyOf(d.clientPhone), target: d.appointmentDate, now };
  if (checks.hours && !withinHours(hours, d.appointmentDate, duration, zone)) return slotRefused(deps, "outside_business_hours", 400, slot);

  // Minors policy (#177): the panel warns and never blocks a minor; the companion is kept only when the policy needs
  // it, and a kept companion must be a name, not a phrase such as "su mamá" (owner, 8-dic).
  // The age or year (#247): optional; what is typed wins, nothing typed copies the patient's latest visit.
  const said = storedAgeFrom({ age: d.clientAge }, now, zone);
  if (said.kind === "invalid") return fail(400, "age_invalid");
  const carried = said.kind === "none" && deps.knownPatientAge ? await deps.knownPatientAge(tenant.id, d.clientPhone) : null;
  const ageFacts: StoredAge = said.kind === "set" ? said.stored : carried ?? NO_AGE;
  const minors: MinorsInput = { policy: minorsPolicyOf(tenant.minorsPolicy), age: safeAgeOf(ageFacts, now, zone), companionName: d.companionName };
  if (isRefusedCompanion(minors)) return fail(400, "companion_full_name_required");

  const userId = await deps.guestUserId(tenant.id, d.clientPhone, d.clientName);
  const referral = d.requesterPhone
    ? referralOf(true, d.requesterPhone, await deps.knownPatientName(tenant.id, d.requesterPhone))
    : { referredByKey: null, referredByName: null };
  const text = buildCalendarText({
    serviceName: product.name,
    customerName: d.clientName,
    petName: pet || null,
    reason: d.notes,
    fallbackReason: PANEL_FALLBACK_REASON,
    phone: d.clientPhone,
    age: ageFacts.customerBirthYear === null ? minors.age : null,
    birthYear: ageFacts.customerBirthYear,
    modality: modality.modality,
  });

  const result = await deps.createVisit({
    tenantId: tenant.id,
    userId,
    productId: product.id,
    appointmentDate: d.appointmentDate,
    durationMinutes: duration,
    // D1: confirmed on the call means no SI request in the reminder.
    status: d.alreadyConfirmed ? "CONFIRMED" : "PENDING",
    customerConfirmedAt: d.alreadyConfirmed ? now : null,
    customerName: d.clientName,
    customerPhone: d.clientPhone,
    customerEmail: d.clientEmail,
    ...ageFacts,
    companionName: storedCompanionName(minors),
    modality: modality.modality,
    notes: d.notes,
    petName: pet || null,
    petSpecies: usesPets ? d.petSpecies : null,
    referredByKey: referral.referredByKey,
    referredByName: referral.referredByName,
    checkConflicts: checks.conflicts,
    bookingChannel: "PANEL",
    whatsappConsentAt: d.whatsappConsent ? now : null,
    whatsappConsentSource: d.whatsappConsent ? "PANEL_STAFF" : null,
    calendar: { ...text, attendeeEmail: attendeeOf(d.clientEmail), location: tenant.hasPhysicalLocation ? tenant.address : null },
  });
  if (!result.ok) return slotRefused(deps, "slot_unavailable", 409, slot, result.conflict);

  const synced = await calendarSyncedFor(deps, tenant.id, result.appointment);
  return { status: 201, body: { ...visitBody(role, result.appointment, synced), minorsNotice: panelMinorsNotice(minors) } };
}

// ── Edit ─────────────────────────────────────────────────────────────────────

function calendarFieldsOf(v: VisitRow): CalendarFields {
  return {
    appointmentDate: v.appointmentDate,
    durationMinutes: v.durationMinutes,
    productId: v.productId,
    customerName: v.customerName,
    customerAge: v.customerAge,
    customerBirthYear: v.customerBirthYear ?? null,
    notes: v.notes,
    modality: v.modality,
    customerEmail: v.customerEmail,
  };
}

/** The edit changes the time or the length and nothing the event's text is made of (#245, D7). */
function changesOnlyTheTime(before: VisitRow, after: VisitRow): boolean {
  return (
    before.productId === after.productId &&
    before.customerName === after.customerName &&
    before.customerAge === after.customerAge &&
    (before.customerBirthYear ?? null) === (after.customerBirthYear ?? null) &&
    before.notes === after.notes
  );
}

/** The visit's calendar event after an edit: new text, or a new event when the video link, address or guest change. */
async function syncEditedEvent(
  deps: PanelDeps,
  tenant: PanelTenant,
  before: VisitRow,
  after: VisitRow,
  extra: { productName: string; petName: string | null }
): Promise<{ visit: VisitRow; synced: boolean; note?: "calendar_changed" }> {
  // An imported visit: only a new time or duration reaches its event, and only the time (plan v14, part 1). A change
  // of modality or email never rebuilds the business's event; text changes stay in the app (#189).
  if (isImported(after)) {
    const moved = await deps.moveImportedEvent(tenant.id, before, after);
    const visit = moved.linkCleared ? (await deps.reloadVisit(tenant.id, after.id)) ?? after : after;
    return { visit, synced: moved.synced, note: moved.note };
  }
  const effect = calendarEffectOf(calendarFieldsOf(before), calendarFieldsOf(after));
  if (effect === "none") return { visit: after, synced: true };
  const text = textFor(after, extra.productName, extra.petName);
  const range = { start: after.appointmentDate, end: endOf(after.appointmentDate, after.durationMinutes) };
  if (effect === "update") {
    return { visit: after, synced: await deps.updateEvent(tenant.id, after, range, text, { onlyIfMoved: changesOnlyTheTime(before, after) }) };
  }

  const replaced = await deps.replaceEvent(tenant.id, after, {
    ...text,
    ...range,
    attendeeEmail: attendeeOf(after.customerEmail),
    modality: after.modality,
    location: tenant.hasPhysicalLocation ? tenant.address : null,
  });
  if (replaced) return { visit: replaced, synced: await calendarSyncedFor(deps, tenant.id, replaced) };
  // Show what is really stored (the old event may be gone), and say the calendar was not updated.
  return { visit: (await deps.reloadVisit(tenant.id, after.id)) ?? after, synced: false };
}

/** The modality after a service or modality change: kept when the new service still offers it. */
function modalityAfterEdit(
  tenant: PanelTenant,
  product: PanelProduct,
  current: Modality | null,
  requestedChange: Modality | null | undefined
): { ok: true; modality: Modality | null } | { ok: false; error: string } {
  const allowed = effectiveModes(tenant.serviceModes, product.visitModes);
  const requested = requestedChange !== undefined ? requestedChange : current && allowed.includes(current) ? current : undefined;
  const resolved = resolveModality(tenant.serviceModes, requested, product.visitModes);
  return resolved.ok ? { ok: true, modality: resolved.modality } : { ok: false, error: resolved.error };
}

/**
 * The companion after an edit (#177). Recomputed only when the age or the companion is sent. Under WITH_COMPANION:
 * kept for a minor, removed otherwise. Under another policy (the business changed it after the booking) a stored
 * companion stays until the age is 18 or more; none is added, replaced or cleared (owner, 7-dic).
 * A companion that arrives changed and would be kept must be a name (owner, 8-dic): `refused`. The one already stored
 * is not checked again, so an older visit can still be edited. `input` is what the notice reads.
 */
function companionAfterEdit(
  tenant: PanelTenant,
  visit: VisitRow,
  d: { companionName?: string | null },
  /** The safe age of today after the edit (#247), and whether the edit sent the age or year. */
  ageNow: { age: number | null; sent: boolean },
): { changed: boolean; refused: boolean; next: string | null; input: MinorsInput } {
  const policy = minorsPolicyOf(tenant.minorsPolicy);
  const age = ageNow.age;
  const current = visit.companionName ?? null;
  if (!ageNow.sent && d.companionName === undefined) {
    return { changed: false, refused: false, next: current, input: { policy, age, companionName: current } };
  }
  const sent = d.companionName !== undefined && cleanCompanionName(d.companionName) !== current;
  const next =
    policy === "WITH_COMPANION"
      ? storedCompanionName({ policy, age, companionName: sent ? d.companionName : current })
      : keptCompanion(current, age);
  const refused = sent && isRefusedCompanion({ policy, age, companionName: d.companionName });
  return { changed: next !== current, refused, next, input: { policy, age, companionName: next } };
}

/** A companion stored before the policy changed: kept while the person is a minor; never a new one. */
function keptCompanion(current: string | null, age: number | null): string | null {
  return isMinor(age) ? current : null;
}

export async function editCore(
  input: { role: string; tenantId: string; appointment: VisitRow; body: unknown; now: Date },
  deps: PanelDeps
): Promise<PanelResult> {
  const { role, tenantId, appointment, now } = input;
  if (!isEditableStatus(appointment.status)) return fail(400, "appointment_not_editable");
  const parsed = parsePanelEdit(input.body, now);
  if (!parsed.ok) return fail(400, parsed.error);
  const d = parsed.data;

  const productChanged = d.productId !== undefined && d.productId !== appointment.productId;
  const [tenant, product, petName] = await Promise.all([
    deps.editTenant(tenantId),
    deps.findProduct(tenantId, productChanged ? (d.productId as string) : appointment.productId, { activeOnly: false }),
    appointment.petId ? deps.petName(appointment.petId) : Promise.resolve(null),
  ]);
  if (!tenant) return fail(404, "tenant_not_found");
  if (!product) return fail(404, "product_not_found");
  if (productChanged && !isBookableByTeam(product, tenant)) return fail(400, "not_bookable");

  let modality = appointment.modality;
  if (productChanged || d.modality !== undefined) {
    const next = modalityAfterEdit(tenant, product, modality, d.modality);
    if (!next.ok) return fail(400, next.error);
    modality = next.modality;
  }

  const zoneNow = usableTimeZone(tenant.timeZone);
  let ageChanges: Pick<VisitChanges, "customerAge" | "customerBirthYear" | "customerAgeStatedOn"> = {};
  let ageFacts: StoredAge = {
    customerAge: appointment.customerAge,
    customerBirthYear: appointment.customerBirthYear ?? null,
    customerAgeStatedOn: appointment.customerAgeStatedOn ?? null,
  };
  if (d.clientAge !== undefined) {
    // Sent empty removes the data; sent with a value says it now, and the last thing said wins (#247).
    const said = d.clientAge === null ? { kind: "set" as const, stored: NO_AGE } : storedAgeFrom({ age: d.clientAge }, now, zoneNow);
    if (said.kind === "invalid") return fail(400, "age_invalid");
    if (said.kind === "set") {
      ageFacts = said.stored;
      ageChanges = { ...said.stored };
    }
  }
  const companion = companionAfterEdit(tenant, appointment, d, { age: safeAgeOf(ageFacts, now, zoneNow), sent: d.clientAge !== undefined });
  if (companion.refused) return fail(400, "companion_full_name_required");

  const changes: VisitChanges = {
    ...(companion.changed ? { companionName: companion.next } : {}),
    ...(productChanged ? { productId: product.id, durationMinutes: product.durationMinutes || DEFAULT_SERVICE_DURATION } : {}),
    // A length sent on purpose (stretched on the agenda, #225) wins over the service's own.
    ...(d.durationMinutes !== undefined ? { durationMinutes: d.durationMinutes } : {}),
    ...(d.appointmentDate ? { appointmentDate: d.appointmentDate } : {}),
    ...(d.clientName !== undefined ? { customerName: d.clientName } : {}),
    ...ageChanges,
    ...(d.clientEmail !== undefined ? { customerEmail: d.clientEmail } : {}),
    ...(d.notes !== undefined ? { notes: d.notes } : {}),
    ...(modality !== appointment.modality ? { modality } : {}),
  };

  // A visit that already started keeps its length, like its time (#225: stretching follows "Editar").
  const stretched = d.durationMinutes !== undefined && d.durationMinutes !== appointment.durationMinutes;
  if (stretched && !d.appointmentDate && appointment.appointmentDate.getTime() <= now.getTime()) return fail(400, "date_in_past");

  const start = changes.appointmentDate ?? appointment.appointmentDate;
  const duration = changes.durationMinutes ?? appointment.durationMinutes;
  const hours = parseBusinessHours(tenant.businessHours);
  const checks = scheduleChecksFor(role, d.override);
  const timeChanged = start.getTime() !== appointment.appointmentDate.getTime() || duration !== appointment.durationMinutes;
  const zone = usableTimeZone(tenant.timeZone);
  const slot = {
    tenantId,
    zone,
    hours,
    durationMinutes: duration,
    productId: changes.productId ?? appointment.productId,
    patientKey: appointment.patientKey,
    target: start,
    now,
    exclude: { appointmentId: appointment.id, externalEventId: appointment.externalEventId },
  };
  // A stretch ends on the day the visit starts, for every role (#225). Only a stretch: the owner may still create or
  // move a visit that crosses midnight or lasts several days (a tour), as before.
  if (stretched && !endsSameDay(start, duration, zone)) return fail(400, "duration_crosses_day");
  if (timeChanged && checks.hours && !withinHours(hours, start, duration, zone)) return slotRefused(deps, "outside_business_hours", 400, slot);

  const result = await deps.updateVisit(tenantId, appointment, changes, checks.conflicts);
  if (!result.ok) {
    return result.reason === "not_found" ? fail(404, "appointment_not_found") : slotRefused(deps, "slot_unavailable", 409, slot, result.conflict);
  }

  const { visit, synced, note } = await syncEditedEvent(deps, tenant, appointment, result.appointment, { productName: product.name, petName });
  return { status: 200, body: { ...visitBody(role, visit, synced, note), minorsNotice: panelMinorsNotice(companion.input) } };
}

// ── Reopen (owner decision of 2026-11-14) ────────────────────────────────────

export type ReopenOutcome =
  | { ok: true; appointment: VisitRow | null; calendarSynced: boolean }
  | { ok: false; result: PanelResult };

/**
 * A status change back to Pending or Confirmed (reopenPlanFor): a future visit needs its slot free, for every role,
 * and gets its calendar event back; a past cancelled one is refused; a past no-show or attended is a plain fix.
 * `appointment: null` means nothing was written here (the caller applies the status as usual).
 */
export async function reopenCore(
  input: { tenantId: string; appointment: VisitRow; toStatus: AppointmentStatus; now: Date },
  deps: PanelDeps
): Promise<ReopenOutcome> {
  const { tenantId, appointment, now } = input;
  const plan = reopenPlanFor(String(appointment.status), input.toStatus, appointment.appointmentDate, now);
  if (plan === "none" || plan === "allow") return { ok: true, appointment: null, calendarSynced: true };
  if (plan === "window_closed") return { ok: false, result: fail(400, "restore_window_closed") };

  const [tenant, product, petName] = await Promise.all([
    deps.editTenant(tenantId),
    deps.findProduct(tenantId, appointment.productId, { activeOnly: false }),
    appointment.petId ? deps.petName(appointment.petId) : Promise.resolve(null),
  ]);
  if (!tenant || !product) return { ok: false, result: fail(404, "appointment_not_found") };

  const reopened = await deps.reopenVisit(tenantId, appointment, input.toStatus, now);
  if (!reopened.ok) {
    if (reopened.reason === "not_found") return { ok: false, result: fail(404, "appointment_not_found") };
    const result = await slotRefused(deps, "slot_unavailable", 409, {
      tenantId,
      zone: usableTimeZone(tenant.timeZone),
      hours: parseBusinessHours(tenant.businessHours),
      durationMinutes: appointment.durationMinutes,
      productId: appointment.productId,
      patientKey: appointment.patientKey,
      target: appointment.appointmentDate,
      now,
      exclude: { appointmentId: appointment.id, externalEventId: appointment.externalEventId },
    }, reopened.conflict);
    return { ok: false, result };
  }

  const visit = reopened.appointment;
  const event = await deps.reopenEvent(tenantId, visit);
  // An imported visit never gets a new event (owner, Q24): its paint is undone, or it reopens with no event and the
  // agenda says "Sin evento en tu calendario".
  if (isImported(visit)) {
    const current = event === "gone" ? (await deps.reloadVisit(tenantId, visit.id)) ?? visit : visit;
    return { ok: true, appointment: current, calendarSynced: event !== "failed" };
  }
  // A painted event is back to its color: nothing to replace.
  if (event === "restored") {
    const current = (await deps.reloadVisit(tenantId, visit.id)) ?? visit;
    return { ok: true, appointment: current, calendarSynced: true };
  }
  // The inactive visit lost its calendar event: put it back.
  const replaced = await deps.replaceEvent(tenantId, visit, {
    ...textFor(visit, product.name, petName),
    start: visit.appointmentDate,
    end: endOf(visit.appointmentDate, visit.durationMinutes),
    attendeeEmail: attendeeOf(visit.customerEmail),
    modality: visit.modality,
    location: tenant.hasPhysicalLocation ? tenant.address : null,
  });
  const current = replaced ?? (await deps.reloadVisit(tenantId, visit.id)) ?? visit;
  return { ok: true, appointment: current, calendarSynced: await calendarSyncedFor(deps, tenantId, current) };
}

