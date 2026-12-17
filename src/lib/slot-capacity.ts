// src/lib/slot-capacity.ts
// The one rule that says whether a time is free, with shared spaces ("espacios": chairs, rooms, a nursing area).
// Pure: no database, so every door (web, bot, panel, Newy AI, alternatives) asks the same question.
//
// Two lanes:
//  - Exclusive lane (a service with no space, as before shared spaces existed): it does not overlap ANY other visit,
//    shared or exclusive. A consultation that is exclusive is the doctor's whole hour (decision of 2026-12-10).
//  - A shared space: a service that uses a space meets the other visits that use the same space, and the people at
//    one instant must fit in the space's places. It is still refused by an exclusive visit at that time, so the
//    exclusive service keeps the doctor's hour whichever lane the other visit is in.
// An event on the connected calendar blocks both lanes, and the same person never holds two overlapping visits.

/** One use of a space by a service or by a booked visit (phase 1 always uses 1 unit). */
export interface PoolUse {
  readonly resourceId: string;
  readonly units: number;
}

/** A busy stretch: a booked visit (has `appointmentId`) or an event of the connected calendar (has none). */
export interface BusySpan {
  readonly start: number;
  readonly end: number;
  readonly appointmentId?: string;
  readonly externalEventId?: string;
  /** Phone key of the patient of a booked visit. */
  readonly patientKey?: string | null;
  /** Spaces the visit uses; none or missing = the exclusive lane (also an old row with no service data). */
  readonly pools?: readonly PoolUse[];
}

/** Places of each space of the business, by space id. */
export type PoolCapacity = ReadonlyMap<string, number>;

/** What the new visit needs: the spaces its service uses (empty = exclusive lane). */
export interface SlotService {
  readonly pools: readonly PoolUse[];
}

export interface SlotOptions {
  /** A visit being moved does not block its own slot. */
  readonly self?: { readonly appointmentId?: string | null; readonly externalEventId?: string | null };
  /** The patient of the new visit: a person cannot hold two overlapping visits. */
  readonly patientKey?: string | null;
}

/** A space the business no longer has counts as one place, never as unlimited. */
const UNKNOWN_SPACE_PLACES = 1;

function isVisit(span: BusySpan): boolean {
  return span.appointmentId !== undefined;
}

function poolsOf(span: BusySpan): readonly PoolUse[] {
  return span.pools ?? [];
}

function isSelf(span: BusySpan, self: SlotOptions["self"]): boolean {
  if (!self) return false;
  if (self.appointmentId && span.appointmentId === self.appointmentId) return true;
  return Boolean(self.externalEventId && span.externalEventId === self.externalEventId);
}

function unitsIn(span: BusySpan, resourceId: string): number {
  return poolsOf(span)
    .filter((use) => use.resourceId === resourceId)
    .reduce((sum, use) => sum + use.units, 0);
}

/**
 * The most units of one space held at the same instant inside [start, end) by the given visits.
 * Counts people at one moment, not visits that touch the window: A 10:00-10:10 and B 10:10-10:20 never meet.
 */
function peakUnits(spans: readonly BusySpan[], resourceId: string, start: number, end: number): number {
  const edges: Array<{ at: number; delta: number }> = [];
  for (const span of spans) {
    const units = unitsIn(span, resourceId);
    if (units === 0) continue;
    edges.push({ at: Math.max(span.start, start), delta: units }, { at: Math.min(span.end, end), delta: -units });
  }
  // At the same instant a visit that ends frees its places before the next one takes them.
  edges.sort((a, b) => a.at - b.at || a.delta - b.delta);
  let current = 0;
  let peak = 0;
  for (const edge of edges) {
    current += edge.delta;
    peak = Math.max(peak, current);
  }
  return peak;
}

/** Why a visit does not fit, in the order the screen explains it. */
export type SlotConflict = "calendar_event" | "same_patient" | "exclusive_busy" | "space_full";

/**
 * The reason a visit of `service` cannot take [start, end), or null when it fits. Given the busy stretches of the day
 * and the spaces' places.
 */
export function slotConflictOf(
  spans: readonly BusySpan[],
  start: Date,
  end: Date,
  service: SlotService,
  capacity: PoolCapacity,
  options: SlotOptions = {}
): SlotConflict | null {
  const from = start.getTime();
  const to = end.getTime();
  const overlapping = spans.filter((span) => !isSelf(span, options.self) && from < span.end && to > span.start);

  // An event the owner wrote by hand blocks both lanes.
  if (overlapping.some((span) => !isVisit(span))) return "calendar_event";
  if (options.patientKey && overlapping.some((span) => span.patientKey === options.patientKey)) return "same_patient";

  // An exclusive service needs the whole hour: any visit that overlaps it refuses it.
  if (service.pools.length === 0) return overlapping.length > 0 ? "exclusive_busy" : null;
  // A shared service still gives way to an exclusive visit at that time (the doctor's hour, whatever the room).
  if (overlapping.some((span) => poolsOf(span).length === 0)) return "exclusive_busy";

  const full = service.pools.some((use) => {
    const places = capacity.get(use.resourceId) ?? UNKNOWN_SPACE_PLACES;
    return peakUnits(overlapping, use.resourceId, from, to) + use.units > places;
  });
  return full ? "space_full" : null;
}

/**
 * Whether [start, end) crosses a booked visit (not the visit itself) that uses one of the service's spaces. A free
 * time that does is a shared time: allowed by the places, offered by the bot only after the clear ones (plan
 * bot-libres-primero). A visit in another space shares nothing, a calendar event or an exclusive visit already makes
 * the time not free, and a service with no space never shares (every free time of it is clear).
 */
export function overlapsSameSpace(
  spans: readonly BusySpan[],
  start: Date,
  end: Date,
  service: SlotService,
  self?: SlotOptions["self"]
): boolean {
  const spaces = new Set(service.pools.map((use) => use.resourceId));
  if (spaces.size === 0) return false;
  const from = start.getTime();
  const to = end.getTime();
  return spans.some(
    (span) =>
      isVisit(span) &&
      !isSelf(span, self) &&
      from < span.end &&
      to > span.start &&
      poolsOf(span).some((use) => spaces.has(use.resourceId))
  );
}

/** Whether a visit of `service` fits in [start, end) given the busy stretches of the day and the spaces' places. */
export function slotIsFree(
  spans: readonly BusySpan[],
  start: Date,
  end: Date,
  service: SlotService,
  capacity: PoolCapacity,
  options: SlotOptions = {}
): boolean {
  return slotConflictOf(spans, start, end, service, capacity, options) === null;
}
