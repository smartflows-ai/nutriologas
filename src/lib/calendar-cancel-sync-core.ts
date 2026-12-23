// src/lib/calendar-cancel-sync-core.ts
// What cancelling and reopening do to a visit's calendar event, per the business's setting (plan importadas-mover-
// google, P12, with the owner's answers of 2026-12-19). I/O is injected (deps), so the tests need no network and no
// database; the real deps are in calendar-cancel-sync.ts. Imported events live on the primary calendar (the import
// reads only "primary"), like the ones the app creates.
import { isImported } from "@/lib/calendar-import-rule";
import { cancelActionFor, type CancelSetting } from "@/lib/calendar-cancel-mode";
import { cancelPaintPatch, paintStateOf, reopenPaintPatch, sendUpdatesFor, type EventPatch } from "@/lib/calendar-cancel-paint";
import { colorMarksOf, reopenBeforeOf, reopenOriginalOf } from "@/lib/visit-own-color";

export interface CancelVisit {
  readonly id: string;
  readonly externalProvider: string | null;
  readonly externalEventId: string | null;
  readonly bookingChannel: string | null;
}

export interface CancelSyncDeps {
  setting(tenantId: string): Promise<CancelSetting>;
  /** The visits' color chosen by the admin (plan §C); null: none, the event gets back the color it had. */
  eventColor(tenantId: string): Promise<string | null>;
  /** The switch "Respetar los colores que pongo a mano en Google" (plan color-de-cita); missing: off. */
  handColors?(tenantId: string): Promise<boolean>;
  /** The switch "Pintar también mis citas importadas" (plan colores-cita-espejo); missing: off. */
  paintImported?(tenantId: string): Promise<boolean>;
  googleToken(tenantId: string): Promise<string | null>;
  /** The raw Google event, or null when it is gone (404, 410). Other failures throw. */
  readEvent(token: string, eventId: string): Promise<any | null>;
  patchEvent(token: string, eventId: string, patch: EventPatch, sendUpdates: "all" | "none"): Promise<void>;
  deleteGoogleEvent(token: string, eventId: string, sendUpdates: "all" | "none"): Promise<void>;
  /** Today's removal of a native event (any provider); false when the provider call failed. */
  deleteNativeEvent(tenantId: string, visit: CancelVisit): Promise<boolean>;
  clearLink(tenantId: string, visitId: string): Promise<void>;
  /** The patient's real email (null for none or a placeholder login): the guest removed or invited again. */
  patientEmail(tenantId: string, visitId: string): Promise<string | null>;
  log(message: string): void;
}

const errorName = (err: unknown) => (err instanceof Error ? err.message : "error");

/** Cancel or "No vino": deletes, paints or leaves the event. Best effort: a failure keeps the link and is logged. */
export async function cancelCalendarEventCore(
  deps: CancelSyncDeps,
  tenantId: string,
  visit: CancelVisit,
  status: "CANCELLED" | "NO_SHOW",
): Promise<void> {
  const imported = isImported(visit);
  const target = { imported, provider: visit.externalProvider, hasEvent: !!visit.externalEventId };
  // The setting only matters for Google; reading it costs nothing when there is no event.
  if (!target.hasEvent) return;
  const action = cancelActionFor(await deps.setting(tenantId), target, status);
  if (action.kind === "none" || !visit.externalEventId) return;

  if (action.kind === "delete" && !imported) {
    if (await deps.deleteNativeEvent(tenantId, visit)) await deps.clearLink(tenantId, visit.id);
    return;
  }
  try {
    const token = await deps.googleToken(tenantId);
    if (!token) return deps.log("[calendar-cancel] No Google token; the event was left as it is");
    if (action.kind === "delete") {
      // An imported event belongs to the business: its guests are not told (P12, sendUpdates=none).
      await deps.deleteGoogleEvent(token, visit.externalEventId, "none");
      return deps.clearLink(tenantId, visit.id);
    }
    const event = await deps.readEvent(token, visit.externalEventId);
    if (!event) return deps.clearLink(tenantId, visit.id);
    const removeEmail = action.removePatient ? await deps.patientEmail(tenantId, visit.id) : null;
    const patch = cancelPaintPatch(paintStateOf(event), action.colorId, removeEmail);
    if (patch) await deps.patchEvent(token, visit.externalEventId, patch, sendUpdatesFor(patch));
  } catch (err) {
    deps.log(`[calendar-cancel] Could not change the event on cancel: ${errorName(err)}`);
  }
}

/**
 * What reopening found: "restored" (our paint undone), "gone" (no event any more; an imported visit's link is cleared),
 * "unmarked" (an event without our paint), "none" (no Google event linked) or "failed" (Google could not be read).
 */
export type ReopenEventOutcome = "restored" | "gone" | "unmarked" | "none" | "failed";

/** Reopen: undoes our paint and invites the patient of a native visit again (owner, 2026-12-19). */
export async function reopenCalendarEventCore(deps: CancelSyncDeps, tenantId: string, visit: CancelVisit): Promise<ReopenEventOutcome> {
  if (visit.externalProvider !== "GOOGLE" || !visit.externalEventId) return "none";
  const imported = isImported(visit);
  try {
    const token = await deps.googleToken(tenantId);
    if (!token) return "failed";
    const event = await deps.readEvent(token, visit.externalEventId);
    if (!event) {
      // An imported visit reopens with no event (owner, Q24): the agenda says "Sin evento en tu calendario".
      if (imported) await deps.clearLink(tenantId, visit.id);
      return "gone";
    }
    const addEmail = imported ? null : await deps.patientEmail(tenantId, visit.id);
    const eventColorId = await deps.eventColor(tenantId);
    // The color it had comes back when it was the visit's own color (plan color-de-cita, arch 4).
    const setting = await deps.setting(tenantId);
    const marks = colorMarksOf(event);
    const ctx = {
      cancelColorId: setting.mode === "keep" ? setting.colorId : null,
      eventColorId,
      handColors: deps.handColors ? await deps.handColors(tenantId) : false,
    };
    // An imported event the app painted (plan colores-cita-espejo, v1.2): switch on, it takes the visits' color like a native
    // one and keeps the color it had saved; switch off (or no visits' color chosen), it gets that color back.
    const paintImported = imported && deps.paintImported ? await deps.paintImported(tenantId) : false;
    const beforeMode = reopenBeforeOf(marks, ctx, imported, paintImported);
    const original = beforeMode === "original" || beforeMode === "rest" ? reopenOriginalOf(marks, ctx, beforeMode) : null;
    const patch = reopenPaintPatch(paintStateOf(event), addEmail, eventColorId, beforeMode, original);
    if (!patch) return "unmarked";
    await deps.patchEvent(token, visit.externalEventId, patch, sendUpdatesFor(patch));
    return "restored";
  } catch (err) {
    deps.log(`[calendar-cancel] Could not restore the event on reopen: ${errorName(err)}`);
    return "failed";
  }
}
