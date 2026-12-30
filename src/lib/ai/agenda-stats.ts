// src/lib/ai/agenda-stats.ts
// Date ranges and agenda figures of the assistant, on the business calendar. Pure.
import { addClinicDays, clinicTimeOf, clinicWeekdayOf } from "@/lib/clinic-time";

/** Both ends included, as YYYY-MM-DD business dates. */
export interface DateKeyRange {
  fromKey: string;
  toKey: string;
}

const WEEK_DAYS = 7;
const MONTH_DAYS = 30;
const YEAR_DAYS = 365;

const range = (todayKey: string, from: number, to: number): DateKeyRange => ({
  fromKey: addClinicDays(todayKey, from),
  toKey: addClinicDays(todayKey, to),
});

/** For the list of visits: "this week" is what comes, past periods are asked by name. Null: no date filter. */
export function agendaRange(period: string | undefined, todayKey: string): DateKeyRange | null {
  switch (period) {
    case "today": return range(todayKey, 0, 0);
    case "tomorrow": return range(todayKey, 1, 1);
    case "week": return range(todayKey, 0, WEEK_DAYS - 1);
    case "month": return range(todayKey, 0, MONTH_DAYS - 1);
    case "past_week": return range(todayKey, -WEEK_DAYS, -1);
    case "past_month": return range(todayKey, -MONTH_DAYS, -1);
    default: return null;
  }
}

/** For summaries of what already happened, today included. */
export function pastRange(period: string | undefined, todayKey: string): DateKeyRange {
  const days = period === "day" ? 1 : period === "week" ? WEEK_DAYS : period === "year" ? YEAR_DAYS : MONTH_DAYS;
  return range(todayKey, 1 - days, 0);
}

/** A summary's "this month" is the calendar month; the other periods count back from today. */
export function summaryRange(period: string | undefined, todayKey: string): DateKeyRange {
  return period === "month" ? { fromKey: `${todayKey.slice(0, 7)}-01`, toKey: todayKey } : pastRange(period, todayKey);
}

export interface AttendedVisit {
  appointmentDate: Date;
  status: string;
  petId: string | null;
  patientKey: string | null;
  customerName: string | null;
  userId: string;
}

const NOT_ATTENDED = ["CANCELLED", "NO_SHOW"];

/** Visits already past that were neither cancelled nor missed, and how many different patients or pets they were. */
export function attendedFigures(visits: readonly AttendedVisit[], now: Date) {
  const attended = visits.filter((visit) => visit.appointmentDate <= now && !NOT_ATTENDED.includes(visit.status));
  // The account comes last: visits written down by the business carry the admin's own.
  const people = new Set(attended.map((v) => v.petId ?? v.patientKey ?? (v.customerName?.trim().toLowerCase() || v.userId)));
  return { visitsAttended: attended.length, peopleAttended: people.size };
}

export interface AgendaVisit {
  appointmentDate: Date;
  status: string;
}

function tally<T>(items: readonly T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return groups;
}

export function busiestSlots(visits: readonly AgendaVisit[], zone: string) {
  const kept = visits.filter((visit) => visit.status !== "CANCELLED");
  const sorted = (groups: Map<string, AgendaVisit[]>) =>
    Array.from(groups, ([key, list]) => ({ key, visits: list.length })).sort((a, b) => b.visits - a.visits);
  return {
    total: kept.length,
    byWeekday: sorted(tally(kept, (v) => clinicWeekdayOf(v.appointmentDate, zone))).map(({ key, visits: n }) => ({ weekday: key, visits: n })),
    byHour: sorted(tally(kept, (v) => `${clinicTimeOf(v.appointmentDate, zone).slice(0, 2)}:00`))
      .slice(0, 5)
      .map(({ key, visits: n }) => ({ hour: key, visits: n })),
  };
}

export function cancellationsByWeekday(visits: readonly AgendaVisit[], zone: string) {
  const count = (list: readonly AgendaVisit[], status: string) => list.filter((v) => v.status === status).length;
  const byWeekday = Array.from(tally(visits, (v) => clinicWeekdayOf(v.appointmentDate, zone)), ([weekday, list]) => ({
    weekday,
    visits: list.length,
    cancelled: count(list, "CANCELLED"),
    noShow: count(list, "NO_SHOW"),
  })).sort((a, b) => b.cancelled + b.noShow - (a.cancelled + a.noShow));
  return { total: visits.length, cancelled: count(visits, "CANCELLED"), noShow: count(visits, "NO_SHOW"), byWeekday };
}
