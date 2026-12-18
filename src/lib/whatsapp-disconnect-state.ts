// src/lib/whatsapp-disconnect-state.ts
// The marks a WhatsApp disconnect leaves in connected_apps.waStatus (no schema change).
// The screen does not resume a disconnect when it is opened again.

export const DISCONNECTING = "disconnecting";
export const DISCONNECT_FAILED = "disconnect_failed";
/** The instance is gone but the row stays, with the bot's prompt and settings, until the business connects again. */
export const DISCONNECTED = "disconnected";
