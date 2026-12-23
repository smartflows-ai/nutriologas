// src/lib/panel-appointments.ts
// HTTP adapter for visits created, edited and reopened from /admin/citas (ticket #103): the real database and
// calendar calls (PanelDeps) and the NextResponse wrappers. The behavior itself lives in panel-appointments-core.ts
// and is tested there with fakes. tenantId and role always come from the session (the routes pass them in).
import { NextResponse } from "next/server";
import type { AppointmentStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { apiErrorWith, type ApiErrorCode } from "@/lib/api-errors";
import { appointmentInclude, createAppointment, syncVisitColor } from "@/lib/appointments-service";
import { reopenCalendarEvent } from "@/lib/calendar-cancel-sync";
import { reopenVisit, replaceCalendarEvent, updateVisit } from "@/lib/appointments-panel-service";
import { hasConnectedCalendar, syncCalendarUpdate } from "@/lib/calendar-sync";
import { nearestFreeSlots, type NearestFreeInput } from "@/lib/free-slots";
import { guestEmailFor } from "@/lib/patient-intake";
import { patientKeyOf } from "@/lib/patient-key";
import { getKnownPatient } from "@/lib/patients";
import { moveImportedEvent } from "@/lib/calendar-import-move-sync";
import { eventAlreadyAt } from "@/lib/native-calendar-mismatch-sync";
import {
  createCore,
  editCore,
  reopenCore,
  type PanelDeps,
  type PanelResult,
  type PanelTenant,
  type VisitRow,
} from "@/lib/panel-appointments-core";

export type { PanelTenant } from "@/lib/panel-appointments-core";

// durationMinutes: stretching a visit on the agenda calendar (#225).
const EDIT_KEYS = ["appointmentDate", "productId", "clientName", "clientAge", "clientEmail", "modality", "notes", "companionName", "durationMinutes"] as const;

/** A PATCH from the panel that changes the visit itself (not only its status or clinical note). */
export function isPanelEdit(body: Record<string, unknown>): boolean {
  return EDIT_KEYS.some((key) => body[key] !== undefined);
}

export const realPanelDeps: PanelDeps = {
  findProduct: (tenantId, productId, { activeOnly }) =>
    prisma.product.findFirst({
      where: { id: productId, tenantId, deletedAt: null, ...(activeOnly ? { isActive: true } : {}) },
      select: { id: true, name: true, durationMinutes: true, itemType: true, requiresBooking: true, visitModes: true },
    }),
  // One guest account per phone; upsert so two first bookings at once never collide (security review, my #7).
  guestUserId: async (tenantId, phone, name) => {
    const email = guestEmailFor(patientKeyOf(phone) as string);
    const user = await prisma.user.upsert({
      where: { tenantId_email: { tenantId, email } },
      create: { tenantId, email, name, role: "CUSTOMER" },
      update: {},
      select: { id: true },
    });
    return user.id;
  },
  knownPatientName: async (tenantId, phone) => (await getKnownPatient(tenantId, patientKeyOf(phone)))?.name ?? null,
  knownPatientAge: async (tenantId, phone) => (await getKnownPatient(tenantId, patientKeyOf(phone)))?.stored ?? null,
  createVisit: async (input) => {
    const result = await createAppointment({ ...input, calendar: { ...input.calendar } });
    return result.ok ? { ok: true, appointment: result.appointment } : { ok: false, conflict: result.conflict };
  },
  updateVisit: (tenantId, visit, changes, checkConflicts) => updateVisit(tenantId, visit, changes, checkConflicts),
  reopenVisit: (tenantId, visit, toStatus, now) => reopenVisit(tenantId, visit, toStatus, now),
  hasCalendar: hasConnectedCalendar,
  updateEvent: async (tenantId, visit, range, text, options) => {
    // "Usar la hora de tu calendario" (#245, D7): when the event already is at the new time, nothing is written to
    // Google (no needless notice to the guests). A read that fails writes as before.
    const alreadyThere = options?.onlyIfMoved ? await eventAlreadyAt(tenantId, visit, range) : false;
    const updated = alreadyThere ? true : await syncCalendarUpdate(tenantId, visit, range, text);
    // A new time is not confirmed any more; a change of text keeps the mark it had.
    await syncVisitColor(tenantId, visit.id, { clear: true });
    return updated;
  },
  reopenEvent: async (tenantId, visit) => {
    const outcome = await reopenCalendarEvent(tenantId, visit);
    // The color it had may be the confirmed one, or not any more: the confirmed mark is set again from the facts.
    if (outcome === "restored") await syncVisitColor(tenantId, visit.id);
    return outcome;
  },
  moveImportedEvent: async (tenantId, before, after) => {
    const moved = await moveImportedEvent(tenantId, before, after);
    // A new time resets the confirmation: the event's confirmed paint goes in the same request, right after its time
    // (plan colores-cita-espejo v1.1). Best effort; an imported event the app never painted is left alone.
    if (before.appointmentDate.getTime() !== after.appointmentDate.getTime()) {
      await syncVisitColor(tenantId, before.id, { clear: true });
    }
    return moved;
  },
  replaceEvent: (tenantId, visit, event) => replaceCalendarEvent(tenantId, visit, event),
  reloadVisit: (tenantId, id) =>
    prisma.appointment.findFirst({ where: { id, tenantId, deletedAt: null }, include: appointmentInclude }),
  freeSlots: (input) => nearestFreeSlots(input),
  petName: async (petId) => (await prisma.pet.findUnique({ where: { id: petId }, select: { name: true } }))?.name ?? null,
  editTenant: (tenantId) =>
    prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        id: true,
        vertical: true,
        isBookingEnabled: true,
        businessHours: true,
        timeZone: true,
        serviceModes: true,
        minorsPolicy: true,
        hasPhysicalLocation: true,
        address: true,
      },
    }),
};

function toResponse(result: PanelResult): NextResponse {
  return NextResponse.json(result.body, { status: result.status });
}

/** A taken or out-of-hours time always comes back with the nearest free times (D10). Used by the restore route. */
export async function slotRefused(code: ApiErrorCode, status: number, ctx: NearestFreeInput): Promise<NextResponse> {
  return apiErrorWith(code, status, { alternatives: await nearestFreeSlots(ctx) });
}

export async function createFromPanel(input: { role: string; tenant: PanelTenant; body: unknown; now: Date }): Promise<NextResponse> {
  return toResponse(await createCore(input, realPanelDeps));
}

export async function editFromPanel(input: {
  role: string;
  tenantId: string;
  appointment: VisitRow;
  body: unknown;
  now: Date;
}): Promise<NextResponse> {
  return toResponse(await editCore(input, realPanelDeps));
}

export type ReopenResult =
  | { ok: true; written: boolean; calendarSynced: boolean }
  | { ok: false; response: NextResponse };

/** Reopen rule (owner decision of 2026-11-14): see reopenCore. `written` means the status is already stored. */
export async function reopenFromPanel(input: {
  tenantId: string;
  appointment: VisitRow;
  toStatus: AppointmentStatus;
  now: Date;
}): Promise<ReopenResult> {
  const outcome = await reopenCore(input, realPanelDeps);
  if (!outcome.ok) return { ok: false, response: toResponse(outcome.result) };
  return { ok: true, written: outcome.appointment !== null, calendarSynced: outcome.calendarSynced };
}
