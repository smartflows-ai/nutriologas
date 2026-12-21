// src/lib/appointments-panel-service.ts
// Database and calendar steps for visits edited or reopened from /admin/citas (ticket #103).
// The rules (who is checked, which fields, what the calendar needs) live in appointment-admin-rules.ts; the HTTP
// handlers in panel-appointments.ts. Same per-day lock as every booking, so two writers never take one slot.
import type { AppointmentStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { appointmentInclude, endOf, linkCreated, lockDay } from "@/lib/appointments-service";
import {
  type BusyPeriod,
  dateKeyInClinicZone,
  getExternalBusyPeriods,
  getNativeBusyPeriods,
  syncCalendarCreate,
  syncCalendarDelete,
  ownColorToCarry,
  type CalendarLink,
  type SyncTarget,
} from "@/lib/calendar-sync";
import { isImported } from "@/lib/calendar-import-rule";
import type { Modality } from "@/lib/patient-intake";
import { rescheduleResetState } from "@/lib/reminder-state";
import { resetsConfirmation } from "@/lib/appointment-admin-rules";
import { slotConflictChecker } from "@/lib/slot-check";
import type { SlotConflict } from "@/lib/slot-capacity";
import { getTenantTimeZone } from "@/lib/tenant-time-zone";

export interface VisitRef extends CalendarLink {
  readonly id: string;
  readonly productId: string;
  readonly patientKey?: string | null;
  readonly appointmentDate: Date;
  readonly durationMinutes: number;
}

export interface VisitChanges {
  readonly productId?: string;
  readonly durationMinutes?: number;
  readonly appointmentDate?: Date;
  readonly customerName?: string;
  readonly customerAge?: number | null;
  readonly customerBirthYear?: number | null;
  readonly customerAgeStatedOn?: Date | null;
  /** Adult who comes with a minor (#177); null removes it. */
  readonly companionName?: string | null;
  readonly customerEmail?: string | null;
  readonly modality?: Modality | null;
  readonly notes?: string | null;
}

export type SlotWrite<T> = { ok: true; appointment: T } | { ok: false; reason: "slot_unavailable" | "not_found"; conflict?: SlotConflict };

/** A visit as the panel handlers return it (with its product and user). */
export type PanelVisit = Awaited<ReturnType<typeof linkCreated>>;

async function slotConflictFor(
  tenantId: string,
  visit: VisitRef,
  productId: string,
  start: Date,
  durationMinutes: number,
  tx: Prisma.TransactionClient,
  external: BusyPeriod[],
  zone: string
): Promise<SlotConflict | null> {
  const date = dateKeyInClinicZone(start, zone);
  const native = await getNativeBusyPeriods(tx, tenantId, date, zone);
  const conflictOf = await slotConflictChecker(tx, tenantId, productId);
  return conflictOf([...native, ...external], start, endOf(start, durationMinutes), {
    self: { appointmentId: visit.id, externalEventId: visit.externalEventId },
    patientKey: visit.patientKey,
  });
}

/** The row just written, or not_found when the write touched nothing (the visit was deleted in between). */
async function readBack(tx: Prisma.TransactionClient, tenantId: string, id: string, count: number): Promise<SlotWrite<PanelVisit>> {
  if (count === 0) return { ok: false, reason: "not_found" };
  const row = await tx.appointment.findFirst({ where: { id, tenantId, deletedAt: null }, include: appointmentInclude });
  return row ? { ok: true, appointment: row } : { ok: false, reason: "not_found" };
}

/**
 * Applies an edit. A new time or duration is checked against the other visits and the calendar when
 * `checkConflicts` is on (staff always; the owner unless overbooking on purpose), and restarts the reminder.
 */
export async function updateVisit(
  tenantId: string,
  visit: VisitRef,
  changes: VisitChanges,
  checkConflicts: boolean
): Promise<SlotWrite<PanelVisit>> {
  const start = changes.appointmentDate ?? visit.appointmentDate;
  const duration = changes.durationMinutes ?? visit.durationMinutes;
  const timeChanged = start.getTime() !== visit.appointmentDate.getTime() || duration !== visit.durationMinutes;
  const check = checkConflicts && timeChanged;
  const zone = await getTenantTimeZone(tenantId);
  const date = dateKeyInClinicZone(start, zone);
  const external = check ? await getExternalBusyPeriods(tenantId, date, zone) : [];

  return lockDay(tenantId, date, async (tx) => {
    const conflict = check ? await slotConflictFor(tenantId, visit, changes.productId ?? visit.productId, start, duration, tx, external, zone) : null;
    if (conflict) return { ok: false as const, reason: "slot_unavailable" as const, conflict };
    // Only a visit that is still not deleted: a delete in between wins and the edit answers 404 (security review S2).
    const written = await tx.appointment.updateMany({
      where: { id: visit.id, tenantId, deletedAt: null },
      // Confirmation and reminder start over on a new start, or a new length with another service (as before); another
      // service with the same length keeps them, and so does a new length alone (#225). Rule: resetsConfirmation.
      data: { ...changes, ...(resetsConfirmation(visit, changes) ? rescheduleResetState() : {}) },
    });
    return readBack(tx, tenantId, visit.id, written.count);
  });
}

/**
 * Reopens a cancelled visit with the restore rules (D17): its slot must be free, for every role. The visit gets a
 * fresh reminder; reopening as CONFIRMED counts as the owner's confirmation, like the Confirmar button.
 */
export async function reopenVisit(
  tenantId: string,
  visit: VisitRef,
  toStatus: AppointmentStatus,
  now: Date
): Promise<SlotWrite<PanelVisit>> {
  const zone = await getTenantTimeZone(tenantId);
  const date = dateKeyInClinicZone(visit.appointmentDate, zone);
  const external = await getExternalBusyPeriods(tenantId, date, zone);
  return lockDay(tenantId, date, async (tx) => {
    const conflict = await slotConflictFor(tenantId, visit, visit.productId, visit.appointmentDate, visit.durationMinutes, tx, external, zone);
    if (conflict) return { ok: false as const, reason: "slot_unavailable" as const, conflict };
    const written = await tx.appointment.updateMany({
      where: { id: visit.id, tenantId, deletedAt: null },
      data: {
        ...rescheduleResetState(),
        status: toStatus,
        customerConfirmedAt: toStatus === "CONFIRMED" ? now : null,
      },
    });
    return readBack(tx, tenantId, visit.id, written.count);
  });
}

export interface EventDetails {
  readonly summary: string;
  readonly description: string;
  readonly start: Date;
  readonly end: Date;
  /** Empty: no invitation goes out. */
  readonly attendeeEmail: string;
  readonly modality: Modality | null;
  readonly location: string | null;
}

/**
 * Puts a new event on the connected calendar for a visit (the old one, if any, is removed first). Used when the
 * modality or the email changes (new video link, address or guest) and when a cancelled visit is reopened.
 * If the old event cannot be removed, nothing changes, so no duplicate event is left on the calendar.
 */
export async function replaceCalendarEvent(tenantId: string, visit: { id: string } & SyncTarget, event: EventDetails) {
  // An imported visit's event belongs to the business: never removed or replaced, and the link stays (#189).
  if (isImported(visit)) return null;
  // Read before the delete: the rebuilt event keeps the visit's own color (plan color-de-cita, arch 3).
  const ownColorId = await ownColorToCarry(tenantId, visit);
  const removed = await syncCalendarDelete(tenantId, visit);
  if (!removed) return null;
  const cleared = await prisma.appointment.updateMany({
    where: { id: visit.id, tenantId, deletedAt: null },
    data: { externalProvider: null, externalEventId: null, meetUrl: null, meetShortCode: null },
  });
  // Deleted in between: no new event for a hidden visit.
  if (cleared.count === 0) return null;
  const synced = await syncCalendarCreate(tenantId, { ...event, bookingChannel: visit.bookingChannel, ownColorId });
  if (!synced) return null;
  // Only an online visit keeps a video link; an in person event has none.
  const meetLink = event.modality === "IN_PERSON" ? null : synced.meetLink;
  return linkCreated(visit.id, synced, meetLink);
}
