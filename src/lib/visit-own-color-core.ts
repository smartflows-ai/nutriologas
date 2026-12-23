// src/lib/visit-own-color-core.ts
// "Color" in the visit panel (plan color-de-cita v3; owner, 2026-12-20): what POST /api/appointments/[id]/calendar-color
// checks and writes. Only an active visit still to come, with an event on the primary Google calendar; never the cancel
// or the confirmed color. The event is read first: gone or cancelled in Google, nothing is created. Only the color and
// our marks change (sendUpdates=none). I/O is injected (deps): the real calls are in visit-own-color-sync.ts.
import { confirmedColorFor, GOOGLE_COLOR_IDS, type CalendarColors } from "@/lib/calendar-event-color";
import { isImported } from "@/lib/calendar-import-rule";
import {
  applyColorPatch,
  calendarColorViewOf,
  colorContextOf,
  colorMarksOf,
  ownColorChoices,
  panelColorPatch,
  type CalendarColorView,
  type ColorPatch,
} from "@/lib/visit-own-color";

export interface OwnColorVisit {
  readonly id: string;
  readonly status: string;
  readonly appointmentDate: Date;
  readonly externalProvider: string | null;
  readonly externalEventId: string | null;
  readonly bookingChannel: string | null;
  /** When the patient confirmed (null: not confirmed). The bot books with status CONFIRMED and no date (arch fix 1). */
  readonly customerConfirmedAt: Date | null;
}

export interface OwnColorSettings {
  readonly colors: CalendarColors;
  readonly handColors: boolean;
  /** The brand's primary color: the default confirmed color. */
  readonly brandHex: string | null;
  /** "Pintar también mis citas importadas" (plan colores-cita-espejo v1.2); missing: off. */
  readonly paintImported?: boolean;
}

export interface OwnColorDeps {
  /** The visit of this business, not deleted; null otherwise. */
  visit(tenantId: string, visitId: string): Promise<OwnColorVisit | null>;
  settings(tenantId: string): Promise<OwnColorSettings>;
  googleToken(tenantId: string): Promise<string | null>;
  /** The raw event, or null when it is gone (404, 410). Other failures throw. */
  readEvent(token: string, eventId: string): Promise<any | null>;
  writeColor(token: string, eventId: string, patch: ColorPatch): Promise<void>;
  log(message: string): void;
}

export type OwnColorCode = "appointment_not_found" | "calendar_color_not_allowed" | "calendar_color_invalid" | "calendar_color_gone" | "calendar_color_failed";

export type SetOwnColorOutcome =
  | { readonly ok: true; readonly calendarColor: CalendarColorView }
  | { readonly ok: false; readonly code: OwnColorCode; readonly status: number };

const ACTIVE = new Set(["PENDING", "CONFIRMED"]);

/** The body: `{ colorId }`, one of Google's ids, or null for "Sin color propio". */
export function colorChoiceInput(body: unknown): { readonly ok: true; readonly colorId: string | null } | { readonly ok: false } {
  if (!body || typeof body !== "object" || !("colorId" in body)) return { ok: false };
  const value = (body as { colorId: unknown }).colorId;
  if (value === null) return { ok: true, colorId: null };
  return typeof value === "string" && GOOGLE_COLOR_IDS.includes(value) ? { ok: true, colorId: value } : { ok: false };
}

const fail = (code: OwnColorCode, status: number): SetOwnColorOutcome => ({ ok: false, code, status });

/** Whether this visit may take a color from the panel: active, still to come, linked to a Google event. */
export function canPaintVisit(visit: OwnColorVisit, now: Date): boolean {
  return (
    ACTIVE.has(visit.status) &&
    visit.appointmentDate.getTime() > now.getTime() &&
    visit.externalProvider === "GOOGLE" &&
    !!visit.externalEventId
  );
}

export async function setOwnColorCore(
  deps: OwnColorDeps,
  tenantId: string,
  visitId: string,
  chosen: string | null,
  now: Date,
): Promise<SetOwnColorOutcome> {
  const visit = await deps.visit(tenantId, visitId);
  if (!visit) return fail("appointment_not_found", 404);
  if (!canPaintVisit(visit, now) || !visit.externalEventId) return fail("calendar_color_not_allowed", 409);
  const { colors, handColors, brandHex, paintImported } = await deps.settings(tenantId);
  const choices = ownColorChoices(colors, brandHex);
  if (chosen !== null && !choices.includes(chosen)) return fail("calendar_color_invalid", 400);
  const ctx = colorContextOf(colors, handColors);
  try {
    const token = await deps.googleToken(tenantId);
    if (!token) return fail("calendar_color_failed", 502);
    const event = await deps.readEvent(token, visit.externalEventId);
    if (!event || event.status === "cancelled") return fail("calendar_color_gone", 409);
    const marks = colorMarksOf(event);
    const patch = panelColorPatch(marks, chosen, {
      imported: isImported(visit),
      // Confirmed is the patient's confirmation, as the confirmed paint reads it (syncVisitColor), never the status.
      confirmed: visit.customerConfirmedAt !== null,
      ctx,
      confirmedColorId: confirmedColorFor(brandHex, colors),
      paintImported: paintImported === true,
    });
    if (patch) {
      try {
        await deps.writeColor(token, visit.externalEventId, patch);
      } catch (err) {
        // What Google refused, for the log only: the event's type and whether it had a color (no title, guests or id).
        const eventType = typeof event.eventType === "string" ? event.eventType : "unknown";
        deps.log(`[calendar-color] Write refused; eventType=${eventType}, hadColor=${marks.colorId !== null}`);
        throw err;
      }
    }
    return { ok: true, calendarColor: calendarColorViewOf(patch ? applyColorPatch(marks, patch) : marks, ctx, choices) };
  } catch (err) {
    deps.log(`[calendar-color] Could not change the event's color: ${err instanceof Error ? err.message : "error"}`);
    return fail("calendar_color_failed", 502);
  }
}
