// src/lib/visit-when.ts
// The "when" line of the calendar's visit panel (#225): the whole range on one line, on the business clock.
// An all-day event says "Todo el día" and never an hour: its stored time (T09:00Z) is not a real start (arch).
import { formatDuration } from "@/lib/duration-units";

const DAY_MS = 86_400_000;

export interface WhenFacts {
  readonly appointmentDate: string;
  readonly durationMinutes: number;
  readonly allDay?: { readonly start: string; readonly endExclusive: string } | null;
}

/** "mié, 23 dic 2026 · 11:30 a. m. – 12:30 p. m. · 1 h", or "jue, 24 dic 2026 · Todo el día". */
export function whenLineOf(visit: WhenFacts, locale: string, zone: string, allDayWord: string, units: Parameters<typeof formatDuration>[1]): string {
  const dayFormat: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short", year: "numeric" };
  if (visit.allDay) {
    // The span's dates are calendar dates, not moments: read them at noon UTC so no zone moves them a day.
    const first = new Date(`${visit.allDay.start}T12:00:00Z`);
    const last = new Date(new Date(`${visit.allDay.endExclusive}T12:00:00Z`).getTime() - DAY_MS);
    const day = (date: Date) => date.toLocaleDateString(locale, { ...dayFormat, timeZone: "UTC" });
    const days = last.getTime() > first.getTime() ? `${day(first)} – ${day(last)}` : day(first);
    return `${days} · ${allDayWord}`;
  }
  const start = new Date(visit.appointmentDate);
  const end = new Date(start.getTime() + visit.durationMinutes * 60_000);
  const time = (date: Date) => date.toLocaleTimeString(locale, { timeZone: zone, hour: "numeric", minute: "2-digit", hour12: true });
  const day = start.toLocaleDateString(locale, { ...dayFormat, timeZone: zone });
  return `${day} · ${time(start)} – ${time(end)} · ${formatDuration(visit.durationMinutes, units)}`;
}
