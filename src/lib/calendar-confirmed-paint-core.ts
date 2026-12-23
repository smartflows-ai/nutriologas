// src/lib/calendar-confirmed-paint-core.ts
// The confirmed paint on a visit's Google event (plan colores-cita-espejo, part A; owner D1, D4, D8): the confirmed color
// when the patient confirms, and the color it had (or the visits' color) when the confirmation ends. A native visit is
// painted as always. An imported visit is painted only with the business's switch "Pintar también mis citas importadas",
// but the app always takes its own paint away from it (also with the switch off). The only thing written is the color and
// our marks (`sendUpdates=none`): never the time, the title or the guests. I/O is injected (deps); the real calls are in
// calendar-sync.ts. Google only: Outlook is never reached from here.
//
// Metaphor: before painting the picture in another house, the app takes a photo of it; when the picture stops being
// "confirmed" the app paints it back as in the photo.
import { confirmedColorFor, type CalendarColors } from "@/lib/calendar-event-color";
import { isImported } from "@/lib/calendar-import-rule";
import {
  colorContextOf,
  colorMarksOf,
  confirmColorPatch,
  importedConfirmPatch,
  type ColorPatch,
} from "@/lib/visit-own-color";

export interface ConfirmedPaintDeps {
  settings(tenantId: string): Promise<{ colors: CalendarColors; handColors: boolean; paintImported: boolean }>;
  googleToken(tenantId: string): Promise<string | null>;
  /** The raw event, or null when it is gone (404, 410). Other failures throw. */
  readEvent(token: string, eventId: string): Promise<any | null>;
  writeColor(token: string, eventId: string, patch: ColorPatch): Promise<void>;
}

export interface ConfirmedPaintTarget {
  readonly externalProvider: string | null;
  readonly externalEventId: string | null;
  readonly bookingChannel: string | null;
}

/** Best effort: it never fails the confirmation, a move or a reopen. */
export async function paintConfirmedCore(
  deps: ConfirmedPaintDeps,
  tenantId: string,
  link: ConfirmedPaintTarget,
  mark: { readonly confirmed: boolean; readonly primaryColor: string | null },
): Promise<void> {
  if (link.externalProvider !== "GOOGLE" || !link.externalEventId) return;
  const imported = isImported(link);
  try {
    const { colors, handColors, paintImported } = await deps.settings(tenantId);
    // An imported visit with the switch off is not painted: Google is not even read (as before this plan).
    if (imported && mark.confirmed && !paintImported) return;
    const token = await deps.googleToken(tenantId);
    if (!token) return;
    const event = await deps.readEvent(token, link.externalEventId);
    if (!event) return;
    const ctx = colorContextOf(colors, handColors);
    const ours = confirmedColorFor(mark.primaryColor, colors);
    const marks = colorMarksOf(event);
    // The chosen confirmed color, else the brand's tone skipping the cancel and visits' colors (owner, fb-215 and v12);
    // unconfirmed, back to the visits' color (native) or to the color it had (imported). A respected own color stays.
    const patch = imported
      ? importedConfirmPatch(marks, { confirmed: mark.confirmed, ours, paintImported, ctx })
      : confirmColorPatch(marks, ours, mark.confirmed, ctx);
    if (patch) await deps.writeColor(token, link.externalEventId, patch);
  } catch (err) {
    console.error("[calendar-sync] Could not mark the calendar event:", err instanceof Error ? err.message : "error");
  }
}
