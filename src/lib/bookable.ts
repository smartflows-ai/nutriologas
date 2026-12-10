// src/lib/bookable.ts
import { fitsInOneDay, MINUTES_PER_UNIT } from "@/lib/duration-units";
// Two rules for "this item is booked by appointment", one per who books it.
// Customers (web and WhatsApp bot): the tenant has booking on AND the item opts in (`requiresBooking`). Items that
// customers cannot book are information only (price and description).
export function isBookable(product: { requiresBooking: boolean }, tenant: { isBookingEnabled: boolean }): boolean {
  return tenant.isBookingEnabled && product.requiresBooking;
}

// The team (owner and staff, from the panel): any item with booking on, and any service whose duration fits in a day,
// in a business with booking on. Whether customers can book it alone and whether it is visible in the store never
// close the panel. A service with no duration, or one of a day or more, and no booking is information only (a tour
// or a stay quoted through another service): the agenda cannot hold it, so it is not offered.
export function isBookableByTeam(
  product: { itemType: string; requiresBooking: boolean; durationMinutes: number | null },
  tenant: { isBookingEnabled: boolean }
): boolean {
  if (!tenant.isBookingEnabled) return false;
  return product.requiresBooking || (product.itemType === "SERVICE" && fitsInOneDay(product.durationMinutes));
}

// Prisma filter for the products the team can book (same rule as isBookableByTeam, minus the business switch).
// Not filtered by `isActive`: a hidden service can still be booked by the team.
export const TEAM_BOOKABLE_WHERE = {
  OR: [{ requiresBooking: true }, { itemType: "SERVICE" as const, durationMinutes: { gt: 0, lt: MINUTES_PER_UNIT.DAYS } }],
};
