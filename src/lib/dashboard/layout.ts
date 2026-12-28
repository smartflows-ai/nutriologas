// src/lib/dashboard/layout.ts
// Which dashboard blocks a business sees, from its vertical profile and what it has turned on. Pure. Screens read
// these flags; they never compare the vertical's name.
import { getVerticalProfile, type CustomerSubject } from "@/lib/vertical-profile";

export interface DashboardBlocks {
  readonly subject: CustomerSubject;
  readonly usesPets: boolean;
  readonly booking: boolean;
  readonly store: boolean;
  readonly whatsapp: boolean;
  readonly modality: boolean;
  readonly species: boolean;
  readonly leadTime: boolean;
  /** Shared spaces show only when the business also has some. */
  readonly spaces: boolean;
}

export function dashboardBlocks(business: {
  vertical: string | null | undefined;
  isBookingEnabled: boolean;
  hasWhatsApp: boolean;
}): DashboardBlocks {
  const profile = getVerticalProfile(business.vertical, business.isBookingEnabled);
  const booking = business.isBookingEnabled;
  return {
    subject: profile.subject,
    usesPets: profile.usesPets,
    booking,
    store: profile.hasOrders,
    whatsapp: business.hasWhatsApp,
    modality: booking && profile.subject === "patient",
    species: booking && profile.usesPets,
    leadTime: booking && profile.subject === "traveler",
    spaces: booking && profile.serviceFirst,
  };
}
