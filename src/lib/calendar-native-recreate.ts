// src/lib/calendar-native-recreate.ts
// Ticket #245, D6 and D8: "Crear el evento de nuevo" on a visit made in the app whose Google event is gone (D6), or on
// an imported visit that is alive and has no event (D8, owner 2026-12-20: the one exception to "an imported visit never
// gets a new event"). Only a person presses it; the app never does it alone. Order of the rule: (1) refuse what cannot be done before Google is touched;
// (2) read the old event, and when it still lives create nothing (someone brought it back since the warning) and when
// the read fails create nothing either (it could be a duplicate); (3) create; (4) change the link with a full condition
// (visit, business, not deleted, still pending or confirmed, the old link) so that two presses at once leave one event: the one that loses removes
// the event it just made. Pure with injected I/O (real calls in calendar-native-recreate-sync.ts).
import { isEditableStatus } from "@/lib/appointment-admin-rules";
import { isImported } from "@/lib/calendar-import-rule";
import type { EventDetails } from "@/lib/panel-appointments-core";

/** The stored visit, read with the session's tenant and deletedAt: null. */
export interface RecreateVisit {
  readonly id: string;
  readonly status: string;
  readonly appointmentDate: Date;
  readonly durationMinutes: number;
  readonly bookingChannel: string | null;
  readonly externalProvider: string | null;
  readonly externalEventId: string | null;
  /** The short link the patient may already have (/online/<code>); kept when the event is made again. */
  readonly meetShortCode: string | null;
}

/** The event just made: what is stored on the visit. */
export interface CreatedEventLink {
  readonly externalProvider: string;
  readonly externalEventId: string;
  readonly meetLink: string | null;
}

export interface RecreateDeps {
  findVisit(tenantId: string, id: string): Promise<RecreateVisit | null>;
  /** The provider `createEvent` would write to (the connected calendar), null when none. */
  connectedProvider(tenantId: string): Promise<string | null>;
  /** The event's text and guests, built like any new event of the visit; null when the service or business is gone. */
  detailsOf(tenantId: string, visit: RecreateVisit): Promise<EventDetails | null>;
  /** The old event as Google has it, null when gone (404 or 410). Throws when Google cannot be read. */
  readEvent(tenantId: string, eventId: string): Promise<{ status?: string } | null>;
  /** Null when there is no calendar, no key, or Google refused. */
  createEvent(tenantId: string, visit: RecreateVisit, details: EventDetails): Promise<CreatedEventLink | null>;
  /** Changes the link only while it still is the old one (D8: still empty); false when nothing was written (lost the race, deleted). */
  relink(tenantId: string, visit: RecreateVisit, link: CreatedEventLink, details: EventDetails): Promise<boolean>;
  /** False when the extra event could not be removed (it stays in the calendar until someone removes it). */
  removeCreated(tenantId: string, link: CreatedEventLink): Promise<boolean>;
  log(message: string): void;
}

export type RecreateOutcome =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly code: "appointment_not_found" | "appointment_not_editable" | "date_in_past" | "calendar_event_not_linked" | "calendar_event_exists" | "calendar_event_failed" | "calendar_google_required";
      readonly status: number;
    };

const errorName = (err: unknown) => (err instanceof Error ? err.message : "error");

/** Removes the event just made; when Google refuses, says so in the log so the extra event can be found and removed. */
async function removeExtra(deps: RecreateDeps, tenantId: string, visitId: string, link: CreatedEventLink): Promise<void> {
  const removed = await deps.removeCreated(tenantId, link);
  if (!removed) deps.log(`[calendar-native-recreate] Visit ${visitId}: an extra event (${link.externalEventId}) could not be removed`);
}

/** The write changed nothing: say why. The visit is read again (only on this path), so a cancel is not called a duplicate. */
async function lostWriteOutcome(deps: RecreateDeps, tenantId: string, id: string): Promise<RecreateOutcome> {
  const now = await deps.findVisit(tenantId, id);
  if (!now) return { ok: false, code: "appointment_not_found", status: 404 };
  if (!isEditableStatus(now.status)) return { ok: false, code: "appointment_not_editable", status: 409 };
  return { ok: false, code: "calendar_event_exists", status: 409 };
}

export async function recreateNativeEventCore(deps: RecreateDeps, tenantId: string, id: string, now: Date): Promise<RecreateOutcome> {
  const visit = await deps.findVisit(tenantId, id);
  if (!visit) return { ok: false, code: "appointment_not_found", status: 404 };
  if (!isEditableStatus(visit.status)) return { ok: false, code: "appointment_not_editable", status: 409 };
  if (visit.appointmentDate.getTime() <= now.getTime()) return { ok: false, code: "date_in_past", status: 400 };
  const imported = isImported(visit);
  // D8: an imported visit must have no link at all (with one, its case is the "No coincide" warning). D6: a visit made
  // in the app needs its Google link, and a visit made in the app with no link at all is out of scope.
  if (imported && visit.externalEventId) return { ok: false, code: "calendar_event_exists", status: 409 };
  if (!imported && (!visit.externalEventId || visit.externalProvider !== "GOOGLE")) {
    return { ok: false, code: "calendar_event_not_linked", status: 409 };
  }
  // The new event goes to the connected calendar: only Google is in scope (D4). Nothing is read or made otherwise.
  if ((await deps.connectedProvider(tenantId)) !== "GOOGLE") return { ok: false, code: "calendar_google_required", status: 409 };
  const details = await deps.detailsOf(tenantId, visit);
  if (!details) return { ok: false, code: "appointment_not_found", status: 404 };

  // An imported visit has no old event to read (D8).
  if (visit.externalEventId) {
    try {
      const old = await deps.readEvent(tenantId, visit.externalEventId);
      if (old && old.status !== "cancelled") return { ok: false, code: "calendar_event_exists", status: 409 };
    } catch (err) {
      deps.log(`[calendar-native-recreate] Visit ${visit.id}: could not read the old event: ${errorName(err)}`);
      return { ok: false, code: "calendar_event_failed", status: 502 };
    }
  }

  const created = await deps.createEvent(tenantId, visit, details);
  if (!created) return { ok: false, code: "calendar_event_failed", status: 502 };

  let linked = false;
  try {
    linked = await deps.relink(tenantId, visit, created, details);
  } catch (err) {
    // The write failed (database, short code): the event just made would be left in Google with no visit.
    deps.log(`[calendar-native-recreate] Visit ${visit.id}: could not store the new link: ${errorName(err)}`);
    await removeExtra(deps, tenantId, visit.id, created);
    return { ok: false, code: "calendar_event_failed", status: 502 };
  }
  if (!linked) {
    await removeExtra(deps, tenantId, visit.id, created);
    return lostWriteOutcome(deps, tenantId, id);
  }
  return { ok: true };
}
