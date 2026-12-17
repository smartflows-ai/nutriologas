// src/lib/slot-check.ts
// Reads the spaces a service uses and gives the check every door asks: "is this time free for this service?".
// The rule itself is pure (src/lib/slot-capacity.ts); this file only loads the data it needs, filtered by business.
import type { Prisma } from "@prisma/client";
import { overlapsSameSpace, slotConflictOf, type BusySpan, type PoolCapacity, type SlotConflict, type SlotOptions, type SlotService } from "@/lib/slot-capacity";

type SpacesDb = Pick<Prisma.TransactionClient, "resource" | "productResource">;

export interface SlotSpaces {
  readonly service: SlotService;
  readonly capacity: PoolCapacity;
}

/** The spaces a service uses and their places. A service with no space is exclusive, as before shared spaces. */
export async function loadSpaces(db: SpacesDb, tenantId: string, productId: string): Promise<SlotSpaces> {
  // The product is read through its business, so a link to another business's space is never counted.
  const links = await db.productResource.findMany({
    where: { productId, product: { tenantId }, resource: { tenantId } },
    select: { resourceId: true, units: true },
  });
  if (links.length === 0) return { service: { pools: [] }, capacity: new Map() };
  const resources = await db.resource.findMany({
    where: { tenantId, id: { in: links.map((l) => l.resourceId) } },
    select: { id: true, places: true },
  });
  return {
    service: { pools: links.map((l) => ({ resourceId: l.resourceId, units: l.units })) },
    capacity: new Map(resources.map((r) => [r.id, r.places])),
  };
}

export type SlotChecker = (spans: readonly BusySpan[], start: Date, end: Date, options?: SlotOptions) => boolean;

/** Same check, but it names the reason when the time does not fit (the panel explains it to the assistant). */
export type SlotConflictChecker = (spans: readonly BusySpan[], start: Date, end: Date, options?: SlotOptions) => SlotConflict | null;

/**
 * One read of the service's spaces, then a check to call for every time of the day. With no service (a free-text
 * lookup that matched none) the exclusive lane applies.
 */
export async function slotConflictChecker(db: SpacesDb, tenantId: string, productId: string | null): Promise<SlotConflictChecker> {
  const { service, capacity } = productId ? await loadSpaces(db, tenantId, productId) : { service: { pools: [] }, capacity: new Map() };
  return (spans, start, end, options) => slotConflictOf(spans, start, end, service, capacity, options);
}

export async function slotChecker(db: SpacesDb, tenantId: string, productId: string | null): Promise<SlotChecker> {
  const conflictOf = await slotConflictChecker(db, tenantId, productId);
  return (spans, start, end, options) => conflictOf(spans, start, end, options) === null;
}

/** Whether a free time crosses another visit of the same space (a shared time, src/lib/slot-capacity.ts). */
export type SharedSpaceChecker = (spans: readonly BusySpan[], start: Date, end: Date) => boolean;

/**
 * One read of the service's spaces for the bot's hour list: the free check and the same-space check (plan
 * bot-libres-primero: clear times are offered before shared ones).
 */
export async function slotCheckers(
  db: SpacesDb,
  tenantId: string,
  productId: string | null
): Promise<{ isFree: SlotChecker; sharesSpace: SharedSpaceChecker }> {
  const { service, capacity } = productId ? await loadSpaces(db, tenantId, productId) : { service: { pools: [] }, capacity: new Map() };
  return {
    isFree: (spans, start, end, options) => slotConflictOf(spans, start, end, service, capacity, options) === null,
    sharesSpace: (spans, start, end) => overlapsSameSpace(spans, start, end, service),
  };
}
