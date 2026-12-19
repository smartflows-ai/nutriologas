// src/lib/chat-day-labels.ts
// WhatsApp panel (plan importadas-mover-google, W2; owner, 2026-12-19): the day shown between messages and the time in
// the chat list. Days are counted on the business's own clock (Tenant.timeZone), so "Hoy" is the same day for the
// whole team. Pure and browser-safe: the instant, "now" and the zone come in as data.
//
// Metaphor: every page of the notebook starts with its date, read on the clinic's wall clock.
import { addClinicDays, clinicDateKeyOf } from "@/lib/clinic-time";
import { localeFor } from "@/lib/utils";

export interface DayWords {
  readonly today: string;
  readonly yesterday: string;
}

/** Days before today that still read as a weekday ("Lunes"); older ones read as a date. */
const WEEK_DAYS_BACK = 6;

function asDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

const capitalized = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);

type DayKind = "today" | "yesterday" | "week" | "older";

function dayKindOf(date: Date, now: Date, zone: string): DayKind {
  const key = clinicDateKeyOf(date, zone);
  const today = clinicDateKeyOf(now, zone);
  if (key === today) return "today";
  if (key === addClinicDays(today, -1)) return "yesterday";
  return key >= addClinicDays(today, -WEEK_DAYS_BACK) && key < today ? "week" : "older";
}

function weekdayOf(date: Date, zone: string, lang: string): string {
  return capitalized(date.toLocaleDateString(localeFor(lang), { weekday: "long", timeZone: zone }));
}

/** The label between messages: "Hoy", "Ayer", the weekday this week, or the full date. */
export function dayLabelOf(value: Date | string, now: Date, zone: string, lang: string, words: DayWords): string {
  const date = asDate(value);
  if (!date) return "";
  const kind = dayKindOf(date, now, zone);
  if (kind === "today") return words.today;
  if (kind === "yesterday") return words.yesterday;
  if (kind === "week") return weekdayOf(date, zone, lang);
  return date.toLocaleDateString(localeFor(lang), { day: "numeric", month: "long", year: "numeric", timeZone: zone });
}

/** The time beside a chat in the list: the time today, "Ayer", the weekday, or a short date. Empty without a message. */
export function listTimeLabelOf(value: Date | string | null, now: Date, zone: string, lang: string, words: DayWords): string {
  const date = asDate(value);
  if (!date) return "";
  const kind = dayKindOf(date, now, zone);
  if (kind === "today") {
    return date.toLocaleTimeString(localeFor(lang), { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zone });
  }
  if (kind === "yesterday") return words.yesterday;
  if (kind === "week") return weekdayOf(date, zone, lang);
  return date.toLocaleDateString(localeFor(lang), { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: zone });
}

/** Indexes of the messages that start a new business day: a day label goes right above each. */
export function dayStartIndexes(messages: readonly { timestamp: string }[], zone: string): Set<number> {
  const starts = new Set<number>();
  let lastKey = "";
  messages.forEach((message, index) => {
    const date = asDate(message.timestamp);
    if (!date) return;
    const key = clinicDateKeyOf(date, zone);
    if (key !== lastKey) starts.add(index);
    lastKey = key;
  });
  return starts;
}
