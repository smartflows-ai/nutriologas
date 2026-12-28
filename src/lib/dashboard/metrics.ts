// src/lib/dashboard/metrics.ts
// The dashboard's numbers. Pure: rows come in, plain objects go out. Days and hours are read on the business clock.
// A cancelled visit is not a visit (it only shows as its own part of the status chart).
import { blocksForDate, type BusinessHours } from "@/lib/business-hours";
import { clinicDateKeyOf, clinicTimeOf } from "@/lib/clinic-time";
import { IMPORT_CHANNEL } from "@/lib/calendar-import-rule";
import { bucketOf, daysBetween, type Period } from "@/lib/dashboard/period";

export interface VisitRow {
  readonly id: string;
  readonly status: string;
  readonly appointmentDate: Date;
  readonly createdAt: Date;
  readonly bookingChannel: string | null;
  readonly patientKey: string | null;
  readonly productId: string;
  readonly petId: string | null;
  readonly species: string | null;
  readonly modality: string | null;
  readonly durationMinutes: number;
  readonly confirmationRequestedAt: Date | null;
  readonly customerConfirmedAt: Date | null;
  readonly autoReleasedAt: Date | null;
}

export interface FirstVisit {
  readonly date: Date;
  readonly imported: boolean;
}

export interface Count {
  readonly key: string;
  readonly count: number;
}

const isLive = (visit: Pick<VisitRow, "status">) => visit.status !== "CANCELLED";

/**
 * Who a visit belongs to: the pet for pet businesses, else the person (by phone). A pet business visit with no pet
 * (an imported calendar event has none) is not a pet, so it does not add one: it would count the owner as a phantom pet.
 */
export function subjectKey(visit: Pick<VisitRow, "patientKey" | "petId">, usesPets: boolean): string | null {
  return usesPets ? visit.petId ?? null : visit.patientKey;
}

/** The columns that say who a visit belongs to and when. */
export type SubjectVisit = Pick<VisitRow, "patientKey" | "petId" | "appointmentDate" | "bookingChannel" | "status">;

export function firstVisits(visits: readonly SubjectVisit[], usesPets: boolean): ReadonlyMap<string, FirstVisit> {
  const firsts = new Map<string, FirstVisit>();
  for (const visit of visits.filter(isLive)) {
    const key = subjectKey(visit, usesPets);
    if (key === null) continue;
    const known = firsts.get(key);
    if (!known || visit.appointmentDate < known.date) {
      firsts.set(key, { date: visit.appointmentDate, imported: visit.bookingChannel === IMPORT_CHANNEL });
    }
  }
  return firsts;
}

/** The earliest live visit of each person and pet, as the database groups them. */
export interface GroupedFirst {
  readonly patientKey: string | null;
  readonly petId: string | null;
  readonly first: Date;
}

/** firstVisits without reading the whole history: `imported` is the same grouping over imported visits only. */
export function firstVisitsFromGroups(
  all: readonly GroupedFirst[],
  imported: readonly GroupedFirst[],
  usesPets: boolean,
): ReadonlyMap<string, FirstVisit> {
  const asVisits = (rows: readonly GroupedFirst[], bookingChannel: string | null): SubjectVisit[] =>
    rows.map((r) => ({ patientKey: r.patientKey, petId: r.petId, appointmentDate: r.first, bookingChannel, status: "" }));
  // Imported first: at the same instant the earlier row wins, so a tie reads as imported.
  return firstVisits([...asVisits(imported, IMPORT_CHANNEL), ...asVisits(all, null)], usesPets);
}

// A first visit in the period makes the person new, imported or not: nobody appears before it in the business's history.
function isNewIn(first: FirstVisit | undefined, period: Period, zone: string): boolean {
  if (!first) return false;
  const day = clinicDateKeyOf(first.date, zone);
  return day >= period.fromKey && day <= period.toKey;
}

const ratio = (part: number, whole: number) => (whole === 0 ? null : part / whole);

export function deltaPercent(current: number, previous: number): number | null {
  return previous === 0 ? null : Math.round(((current - previous) / previous) * 100);
}

export function confirmationFunnel(visits: readonly VisitRow[]) {
  const asked = visits.filter((v) => v.confirmationRequestedAt !== null);
  return {
    asked: asked.length,
    confirmed: asked.filter((v) => v.customerConfirmedAt !== null).length,
    released: asked.filter((v) => v.autoReleasedAt !== null).length,
  };
}

export function visitSummary(
  inPeriod: readonly VisitRow[],
  firsts: ReadonlyMap<string, FirstVisit>,
  period: Period,
  zone: string,
  usesPets: boolean,
) {
  const live = inPeriod.filter(isLive);
  const count = (status: string) => live.filter((v) => v.status === status).length;
  const funnel = confirmationFunnel(inPeriod);
  const people = new Set(live.map((v) => subjectKey(v, usesPets)).filter((key): key is string => key !== null));
  const newPeople = Array.from(people).filter((key) => isNewIn(firsts.get(key), period, zone)).length;
  return {
    total: live.length,
    people: people.size,
    newPeople,
    confirmedRate: ratio(funnel.confirmed, funnel.asked),
    noShowRate: ratio(count("NO_SHOW"), count("NO_SHOW") + count("COMPLETED")),
    // With no earlier period (all time) nobody can have come before it: the share would always read 0.
    returningShare: period.previous === null ? null : ratio(people.size - newPeople, people.size),
  };
}

export interface StatusBucket {
  readonly key: string;
  readonly completed: number;
  readonly confirmed: number;
  readonly pending: number;
  readonly noShow: number;
  readonly cancelled: number;
}

const STATUS_FIELD: Record<string, keyof Omit<StatusBucket, "key">> = {
  COMPLETED: "completed",
  CONFIRMED: "confirmed",
  PENDING: "pending",
  NO_SHOW: "noShow",
  CANCELLED: "cancelled",
};

export function statusTrend(visits: readonly VisitRow[], period: Period, zone: string): StatusBucket[] {
  const buckets = new Map(
    period.bucketKeys.map((key) => [key, { key, completed: 0, confirmed: 0, pending: 0, noShow: 0, cancelled: 0 }]),
  );
  for (const visit of visits) {
    const key = bucketOf(clinicDateKeyOf(visit.appointmentDate, zone), period);
    const field = STATUS_FIELD[visit.status];
    const bucket = key === null ? undefined : buckets.get(key);
    if (bucket && field) bucket[field] += 1;
  }
  return Array.from(buckets.values());
}

export function newVsReturning(
  visits: readonly VisitRow[],
  firsts: ReadonlyMap<string, FirstVisit>,
  period: Period,
  zone: string,
  usesPets: boolean,
) {
  const buckets = new Map(period.bucketKeys.map((key) => [key, { key, fresh: 0, returning: 0 }]));
  for (const visit of visits.filter(isLive)) {
    const key = bucketOf(clinicDateKeyOf(visit.appointmentDate, zone), period);
    const bucket = key === null ? undefined : buckets.get(key);
    if (!bucket) continue;
    const subject = subjectKey(visit, usesPets);
    const first = subject === null ? undefined : firsts.get(subject);
    // New: this visit is the person's very first one.
    if (first && first.date.getTime() === visit.appointmentDate.getTime()) bucket.fresh += 1;
    else bucket.returning += 1;
  }
  return Array.from(buckets.values());
}

export interface Heatmap {
  readonly hours: readonly number[];
  /** Monday first; one number per hour of `hours`. */
  readonly cells: readonly (readonly number[])[];
  readonly max: number;
}

// The usual business day: an earlier or later visit widens it, so none is left out.
const HEATMAP_FROM = 8;
const HEATMAP_TO = 22;

/** When things happen, by weekday and hour on the business clock. */
export function heatmapOf(instants: readonly Date[], zone: string): Heatmap {
  const seen = instants.map((date) => ({
    weekday: (new Date(`${clinicDateKeyOf(date, zone)}T00:00:00Z`).getUTCDay() + 6) % 7,
    hour: Number(clinicTimeOf(date, zone).slice(0, 2)),
  }));
  const found = seen.map((s) => s.hour);
  // A loop, not Math.min(...found): a long history (100k+ messages) overflows the argument limit.
  const first = found.reduce((low, hour) => (hour < low ? hour : low), HEATMAP_FROM);
  const last = found.reduce((high, hour) => (hour > high ? hour : high), HEATMAP_TO);
  const hours = found.length === 0 ? [] : Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const cells = Array.from({ length: 7 }, (_, weekday) =>
    hours.map((hour) => seen.filter((s) => s.weekday === weekday && s.hour === hour).length),
  );
  return { hours, cells, max: Math.max(0, ...cells.flat()) };
}

export function heatmap(visits: readonly VisitRow[], zone: string): Heatmap {
  return heatmapOf(visits.filter(isLive).map((v) => v.appointmentDate), zone);
}

/** The biggest groups and how many are left in the rest. */
export function topCounts(keys: readonly string[], limit: number): { items: Count[]; others: number } {
  const counts = new Map<string, number>();
  for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
  const sorted = Array.from(counts, ([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count);
  const items = sorted.slice(0, limit);
  return { items, others: keys.length - items.reduce((sum, item) => sum + item.count, 0) };
}

/** Counts shown under a word two keys can share: one row per word, the biggest first. */
export function mergeByLabel(counts: readonly Count[], labelOf: (key: string) => string): { label: string; value: number }[] {
  const merged = new Map<string, number>();
  for (const row of counts) merged.set(labelOf(row.key), (merged.get(labelOf(row.key)) ?? 0) + row.count);
  return Array.from(merged, ([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
}

const countBy = (keys: readonly string[]) => topCounts(keys, Number.MAX_SAFE_INTEGER).items;

export function channelSplit(visits: readonly VisitRow[]): Count[] {
  return countBy(visits.filter(isLive).map((v) => v.bookingChannel ?? "UNKNOWN"));
}

export function modalitySplit(visits: readonly VisitRow[]): Count[] {
  return countBy(visits.filter(isLive).map((v) => v.modality ?? "UNKNOWN"));
}

export function speciesSplit(visits: readonly VisitRow[]): Count[] {
  return countBy(visits.filter((v) => isLive(v) && v.petId !== null).map((v) => v.species ?? "UNKNOWN"));
}

/** How long before the visit it was booked. Imported visits have no booking moment of their own. */
export function leadTimeSplit(visits: readonly VisitRow[], zone: string) {
  const split = { sameDay: 0, week: 0, month: 0, more: 0 };
  for (const visit of visits.filter((v) => isLive(v) && v.bookingChannel !== IMPORT_CHANNEL)) {
    const days = daysBetween(clinicDateKeyOf(visit.createdAt, zone), clinicDateKeyOf(visit.appointmentDate, zone));
    if (days <= 0) split.sameDay += 1;
    else if (days <= 7) split.week += 1;
    else if (days <= 30) split.month += 1;
    else split.more += 1;
  }
  return split;
}

export interface Space {
  readonly id: string;
  readonly name: string;
  readonly places: number;
  readonly products: readonly { readonly productId: string; readonly units: number }[];
}

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Share of each shared space's open time that was booked in the given days. */
export function spaceOccupancy(
  spaces: readonly Space[],
  visits: readonly VisitRow[],
  hours: BusinessHours,
  days: readonly string[],
) {
  const open = days.reduce(
    (sum, day) => sum + blocksForDate(hours, day).reduce((s, b) => s + minutesOf(b.end) - minutesOf(b.start), 0),
    0,
  );
  return spaces.map((space) => {
    const units = new Map(space.products.map((p) => [p.productId, p.units]));
    const booked = visits.filter(isLive).reduce((sum, v) => sum + (units.get(v.productId) ?? 0) * v.durationMinutes, 0);
    const capacity = open * space.places;
    return { id: space.id, name: space.name, share: capacity === 0 ? 0 : Math.min(1, booked / capacity) };
  });
}

export function salesByBucket(orders: readonly { createdAt: Date; total: number }[], period: Period, zone: string) {
  const buckets = new Map(period.bucketKeys.map((key) => [key, { key, total: 0 }]));
  for (const order of orders) {
    const key = bucketOf(clinicDateKeyOf(order.createdAt, zone), period);
    const bucket = key === null ? undefined : buckets.get(key);
    if (bucket) bucket.total += order.total;
  }
  return Array.from(buckets.values()).map((b) => ({ key: b.key, total: Math.round(b.total * 100) / 100 }));
}

export function messageTrend(messages: readonly { timestamp: Date; fromMe: boolean }[], period: Period, zone: string) {
  const buckets = new Map(period.bucketKeys.map((key) => [key, { key, received: 0, sent: 0 }]));
  for (const message of messages) {
    const key = bucketOf(clinicDateKeyOf(message.timestamp, zone), period);
    const bucket = key === null ? undefined : buckets.get(key);
    if (bucket) bucket[message.fromMe ? "sent" : "received"] += 1;
  }
  return Array.from(buckets.values());
}
