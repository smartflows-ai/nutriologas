// src/lib/agenda-drag.ts
// Ticket #225 part 3: moving a visit (drag) or changing its length (stretch) on the agenda calendar. Pure and
// client-safe. Decides what is sent (a move sends only the new start; a stretch only the new length, arch) and what
// the question before saving may promise: the WhatsApp notice only on a move that the server would really try
// (phone, the business's "moved" switch on, the patient did not opt out), and the calendar's email to the guest
// whenever the business's calendar event of a visit of the app has a real guest (Google sends it with
// sendUpdates=all; Outlook sends a meeting update to the attendees when the organizer changes the time).
// The per-visit facts come from the server (agenda-drag-notices.ts, in the range read).
import { isValidVisitMinutes } from "@/lib/visit-length";

export type DragKind = "move" | "resize";

export interface DragNotices {
  /** The server tries a WhatsApp notice of the new time (it can still be held back: line off, no permission). */
  readonly whatsapp: boolean;
  /** The guest the business's calendar emails about the change, or null. */
  readonly calendarGuest: string | null;
}

export interface DragTimes {
  /** ISO instant. */
  readonly start: string;
  readonly minutes: number;
}

export type DragChange =
  | { readonly ok: true; readonly body: Readonly<Record<string, unknown>> }
  | { readonly ok: false; readonly error: "date_in_past" | "duration_invalid" | "no_change" };

/**
 * What a drop or a stretch sends. Same rules as "Editar": a new start must be in the future; a visit that already
 * started keeps its length (the server refuses it too).
 */
export function dragChangeOf(kind: DragKind, before: DragTimes, after: DragTimes, now: Date): DragChange {
  if (kind === "move") {
    if (new Date(after.start).getTime() === new Date(before.start).getTime()) return { ok: false, error: "no_change" };
    if (new Date(after.start).getTime() <= now.getTime()) return { ok: false, error: "date_in_past" };
    return { ok: true, body: { appointmentDate: after.start } };
  }
  if (after.minutes === before.minutes) return { ok: false, error: "no_change" };
  if (new Date(before.start).getTime() <= now.getTime()) return { ok: false, error: "date_in_past" };
  if (!isValidVisitMinutes(after.minutes)) return { ok: false, error: "duration_invalid" };
  return { ok: true, body: { durationMinutes: after.minutes } };
}

export interface DragLines extends DragNotices {
  /** A confirmed visit (or one waiting for an answer) gets a new start: it goes back to "Agendada". */
  readonly backToScheduled: boolean;
}

/**
 * The lines the question shows. A new start (a move, or one of the free times offered after a refusal, also when
 * stretching) may send WhatsApp and puts a confirmed visit back to "Agendada"; whatever sends WhatsApp is said before
 * (owner). The calendar's email shows on every change.
 */
export function dragLinesOf(
  kind: DragKind,
  notices: DragNotices | undefined,
  facts: { readonly choosingOtherTime: boolean; readonly wasAsked: boolean },
): DragLines {
  const newStart = kind === "move" || facts.choosingOtherTime;
  return {
    whatsapp: newStart && notices?.whatsapp === true,
    calendarGuest: notices?.calendarGuest ?? null,
    backToScheduled: newStart && facts.wasAsked,
  };
}

/** Picking one of the server's free times after a refusal: it moves the visit, keeping a stretched length. */
export function alternativeBodyOf(kind: DragKind, slotIso: string, after: DragTimes): Record<string, unknown> {
  return kind === "resize" ? { appointmentDate: slotIso, durationMinutes: after.minutes } : { appointmentDate: slotIso };
}
