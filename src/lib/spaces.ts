// src/lib/spaces.ts
// Shared spaces ("espacios": chairs, a room, a nursing area): validation and the link between a service and a space.
// The rule that uses them is src/lib/slot-capacity.ts. Every query here filters by the business.
import type { Prisma } from "@prisma/client";
import { z } from "zod";

export const MAX_SPACE_PLACES = 20;

export const spaceSchema = z.object({
  name: z.string().trim().min(1, "spaceNameRequired").max(60, "spaceNameRequired"),
  places: z.number().int().min(1, "spaceInvalid").max(MAX_SPACE_PLACES, "spaceInvalid"),
});

type SpacesDb = Pick<Prisma.TransactionClient, "resource" | "productResource">;

/** A space of this business, or null. The business comes from the session, never from the request. */
export async function findSpace(db: Pick<SpacesDb, "resource">, tenantId: string, spaceId: string) {
  return db.resource.findFirst({ where: { id: spaceId, tenantId }, select: { id: true, name: true, places: true } });
}

/**
 * Sets the one space a service uses (phase 1: one space, one place per visit). `undefined` leaves it as it is, `null`
 * removes it (the service goes back to one visit at a time). The caller checked the space belongs to the business.
 */
export async function setProductSpace(
  db: SpacesDb,
  tenantId: string,
  productId: string,
  spaceId: string | null | undefined
): Promise<void> {
  if (spaceId === undefined) return;
  await db.productResource.deleteMany({ where: { productId, product: { tenantId } } });
  if (spaceId === null) return;
  await db.productResource.create({ data: { productId, resourceId: spaceId, units: 1 } });
}
