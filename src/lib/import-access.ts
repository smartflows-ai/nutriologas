// src/lib/import-access.ts
// Ticket #201: whether a business can use "import from your calendar". Off for everyone until its id is on the
// server switch; it also needs appointments on and its Google calendar connected. When it is off, the screen and its
// routes answer as if they did not exist.
import { isMediaEnabledFor } from "@/lib/wa-media-rules";

/** Comma-separated business ids that have the import on (same format as the WhatsApp files switch). */
export const IMPORT_SWITCH_ENV = "IMPORT_ENABLED_TENANTS";

export interface ImportAccessInput {
  readonly tenantId: string;
  readonly switchList: string | undefined;
  readonly isBookingEnabled: boolean;
  readonly hasGoogleCalendar: boolean;
}

export function importAvailable(input: ImportAccessInput): boolean {
  // The list reader is shared with the WhatsApp files switch: ids separated by commas, matched whole.
  return input.isBookingEnabled && input.hasGoogleCalendar && isMediaEnabledFor(input.tenantId, input.switchList);
}

/**
 * The account an imported visit may hang from: only the app's own placeholder for a phone, a customer account with no
 * password. Any other account is refused and that row comes back as not saved.
 */
export function isPlaceholderAccount(user: { readonly role: string; readonly passwordHash: string | null }): boolean {
  return user.role === "CUSTOMER" && user.passwordHash === null;
}
