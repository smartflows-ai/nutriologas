// src/lib/import-access.ts
// Ticket #201: whether a business can use "import from your calendar": it books appointments and has its Google
// calendar connected. No server switch (owner, 30-nov: turning it on must not need a redeploy). When it is off, the
// screen and its routes answer as if they did not exist.

export interface ImportAccessInput {
  readonly isBookingEnabled: boolean;
  readonly hasGoogleCalendar: boolean;
}

export function importAvailable(input: ImportAccessInput): boolean {
  return input.isBookingEnabled && input.hasGoogleCalendar;
}

/**
 * The account an imported visit may hang from: only the app's own placeholder for a phone, a customer account with no
 * password. Any other account is refused and that row comes back as not saved.
 */
export function isPlaceholderAccount(user: { readonly role: string; readonly passwordHash: string | null }): boolean {
  return user.role === "CUSTOMER" && user.passwordHash === null;
}
