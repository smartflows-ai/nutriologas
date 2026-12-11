// src/components/admin/appointments/visit-feedback.ts
// The agenda's questions and notices (plan confirmaciones-ui, group A: D6, D7, D11).
// An action that sends the patient a WhatsApp asks first: confirming (also reopening to confirmed), cancelling and
// moving the time. The server sends that message only to a visit with a phone, so a visit without one does not ask.
// Every action ends in one notice: a calendar that could not be updated turns the success into one warning.
import type { Translations } from "@/i18n/types";
import type { FeedbackKind } from "@/components/ui/feedback/feedback-kinds";
import { fill } from "@/lib/utils";
import { clinicDateKeyOf } from "@/lib/clinic-time";

type Texts = Pick<Translations, "agenda" | "feedback">;

export type NoticeAction = "confirm" | "cancel" | "move";

/** The WhatsApp a status change sends (see PATCH /api/appointments/[id]), or null when it sends none. */
export function noticeActionOfStatus(status: string): NoticeAction | null {
  if (status === "CONFIRMED") return "confirm";
  if (status === "CANCELLED") return "cancel";
  return null;
}

/** A visit's day and time as the question shows them, on the business clock (never the browser's). */
export function visitWhen(at: Date, locale: string, zone: string): { dayKey: string; time: string; day: string } {
  return {
    dayKey: clinicDateKeyOf(at, zone),
    time: at.toLocaleTimeString(locale, { timeZone: zone, hour: "2-digit", minute: "2-digit", hour12: true }),
    day: at.toLocaleDateString(locale, { timeZone: zone, weekday: "long", day: "numeric", month: "long" }),
  };
}

export interface VisitQuestionInput {
  readonly action: NoticeAction;
  readonly hasPhone: boolean;
  /** The visit's time on the business clock (HH:MM); for a move, the new time. */
  readonly time: string;
  /** The day in words, only when the title must name it (a move to another day, a cancel that is not today). */
  readonly date?: string | null;
}

export interface VisitQuestion {
  readonly title: string;
  readonly description: string;
  readonly confirmLabel: string;
  readonly cancelLabel?: string;
  readonly tone: "danger" | "neutral";
}

export function visitQuestion(t: Texts, input: VisitQuestionInput): VisitQuestion | null {
  if (!input.hasPhone) return null;
  const a = t.agenda;
  const vars = { time: input.time, date: input.date ?? "" };
  if (input.action === "confirm") {
    return { title: fill(a.confirmVisitTitle, vars), description: a.confirmVisitMessage, confirmLabel: a.confirmVisitAction, tone: "neutral" };
  }
  if (input.action === "move") {
    const title = input.date ? a.moveVisitTitleDate : a.moveVisitTitle;
    return { title: fill(title, vars), description: a.moveVisitMessage, confirmLabel: a.moveVisitAction, tone: "neutral" };
  }
  const title = input.date ? a.cancelVisitTitleDate : a.cancelVisitTitle;
  // "Cancelar" on the way out would read like the action itself: the way out says "Volver".
  return {
    title: fill(title, vars),
    description: a.cancelVisitMessage,
    confirmLabel: a.cancelVisitAction,
    cancelLabel: t.feedback.back,
    tone: "danger",
  };
}

export interface Notice {
  readonly kind: Exclude<FeedbackKind, "error">;
  readonly message: string;
}

export interface StatusResult {
  readonly calendarSynced?: boolean;
  readonly whatsappSent?: boolean;
  /** Already safe for the screen: the server passes it through safeFailureReason. */
  readonly whatsappReason?: string;
}

function doneText(t: Texts, status: string, result: StatusResult): { message: string; kind: Notice["kind"] } | null {
  const a = t.agenda;
  if (status === "CONFIRMED") {
    if (result.whatsappSent) return { kind: "success", message: a.toastConfirmedWa };
    if (result.whatsappReason) return { kind: "info", message: fill(a.toastConfirmedWaReason, { reason: result.whatsappReason }) };
    return { kind: "success", message: a.toastConfirmed };
  }
  if (status === "COMPLETED") return { kind: "success", message: a.toastCompleted };
  if (status === "CANCELLED") return { kind: "success", message: a.toastCancelled };
  if (status === "NO_SHOW") return { kind: "success", message: a.toastNoShow };
  return null;
}

/** The one notice after a status change. */
export function statusNotice(t: Texts, status: string, result: StatusResult): Notice | null {
  const done = doneText(t, status, result);
  if (!done) return null;
  if (result.calendarSynced !== false) return done;
  // The calendar text already says the visit was saved; a WhatsApp that did not go out keeps its own line.
  const lines = done.kind === "info" ? [done.message, t.agenda.toastCalendarNotUpdated] : [t.agenda.toastCalendarNotUpdated];
  return { kind: "warning", message: lines.join("\n") };
}

/** The one notice after a visit is created, edited or restored. */
export function savedNotice(t: Texts, message: string, calendarSynced: boolean): Notice {
  return calendarSynced ? { kind: "success", message } : { kind: "warning", message: t.agenda.toastCalendarNotUpdated };
}
