// src/lib/booking-channel-label.ts
// Ticket #245, D9 (owner, 2026-12-20): the visit panel shows by which means a visit was created. The channel is stored as
// text (`Appointment.bookingChannel`): the web booking writes WEB, the assistant WHATSAPP, the panel PANEL and the import
// IMPORT; older visits have none. Pure and client-safe. A value the app does not know shows nothing, never itself.

export type BookingChannelKey = "whatsapp" | "web" | "panel" | "import";

const KEYS: Readonly<Record<string, BookingChannelKey>> = {
  WHATSAPP: "whatsapp",
  WEB: "web",
  PANEL: "panel",
  IMPORT: "import",
};

/** The text key of a stored channel; null when empty or unknown. Exact match: a stray case or space is not a channel. */
export function bookingChannelKeyOf(channel: string | null | undefined): BookingChannelKey | null {
  if (!channel) return null;
  return Object.prototype.hasOwnProperty.call(KEYS, channel) ? KEYS[channel] : null;
}

/** What the panel shows for a row: only a visit of the app (not a calendar event), whatever its status or deletion. */
export function shownBookingChannel(row: {
  readonly source?: string;
  readonly bookingChannel?: string | null;
  // Accepted so a whole visit can be passed; neither changes the answer.
  readonly status?: string;
  readonly deletedAt?: string | null;
}): BookingChannelKey | null {
  return row.source === "native" ? bookingChannelKeyOf(row.bookingChannel) : null;
}
