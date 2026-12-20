// src/lib/visit-actions.ts
// One place for which buttons a visit offers in /admin/citas (#225): the list card and the calendar's detail panel
// both read it, so a new rule is written once. The level a button takes in the panel (panelTierOf) belongs only to
// the panel; the list keeps its own order. Pure: no React, no database.
import { canOfferConfirm, canOfferReopen, canOfferRestore } from "@/lib/appointment-admin-rules";
import { confirmationState } from "@/lib/confirmation-state";

export type VisitActionKey =
  | "import"
  | "openCalendar"
  | "confirm"
  | "ask"
  | "attended"
  | "noShow"
  | "cancel"
  | "reopen"
  | "restore"
  | "notes"
  | "edit"
  | "delete";

/** primary: the big buttons at the panel foot; secondary: the quieter ones beside them; danger: apart, at the end of
 *  the panel's content and away from the thumb (arch); notes: beside the clinical notes. */
export type PanelTier = "primary" | "secondary" | "danger" | "notes";

export interface VisitActionFacts {
  /** "native" (or missing) for a visit; "google" or "microsoft" for a calendar event. */
  readonly source?: string;
  readonly status: string;
  readonly deletedAt?: string | Date | null;
  readonly appointmentDate: string | Date;
  readonly customerConfirmedAt?: string | Date | null;
  readonly confirmationRequestedAt?: string | Date | null;
  readonly autoReleasedAt?: string | Date | null;
  readonly customerPhone?: string | null;
  readonly whatsappPermission?: string | null;
  readonly htmlLink?: string | null;
}

/** What the person may do here: the page passes these from the role and the screen. */
export interface VisitActionAccess {
  readonly canNotes: boolean;
  readonly canEdit: boolean;
  readonly canDelete: boolean;
  readonly canRestore: boolean;
  /** "Importar" has somewhere to lead (import-focus.ts). */
  readonly canImport: boolean;
}

const EDITABLE = ["PENDING", "CONFIRMED"];
const CLOSED = ["COMPLETED", "CANCELLED", "NO_SHOW"];

export function isCalendarEvent(source: string | undefined): boolean {
  return source === "google" || source === "microsoft";
}

/** The buttons of one visit, in the list card's order. */
export function visitActionsOf(visit: VisitActionFacts, access: VisitActionAccess, now: Date): readonly VisitActionKey[] {
  const at = new Date(visit.appointmentDate);
  if (isCalendarEvent(visit.source)) {
    return [...(access.canImport ? (["import"] as const) : []), ...(visit.htmlLink ? (["openCalendar"] as const) : [])];
  }
  if (visit.deletedAt) return access.canRestore && canOfferRestore(at, now) ? ["restore"] : [];

  const active = visit.status === "PENDING" || visit.status === "CONFIRMED";
  const confirmation = confirmationState({
    customerConfirmedAt: visit.customerConfirmedAt,
    confirmationRequestedAt: visit.confirmationRequestedAt,
    autoReleasedAt: visit.autoReleasedAt,
  });
  const confirmed = confirmation === "confirmed";
  const asks =
    active &&
    !confirmed &&
    confirmation === "not_asked" &&
    Boolean(visit.customerPhone) &&
    visit.whatsappPermission !== "OPTED_OUT" &&
    at.getTime() > now.getTime();
  const keys: VisitActionKey[] = [];
  if (canOfferConfirm(visit.status, confirmed, at, now)) keys.push("confirm");
  if (asks) keys.push("ask");
  if (visit.status === "CONFIRMED") keys.push("attended", "noShow");
  if (active) keys.push("cancel");
  if (CLOSED.includes(visit.status) && canOfferReopen(visit.status, at, now)) keys.push("reopen");
  if (access.canNotes) keys.push("notes");
  if (access.canEdit && EDITABLE.includes(visit.status)) keys.push("edit");
  if (access.canDelete) keys.push("delete");
  return keys;
}

/**
 * The level of a button in the panel. Before the visit's hour, answering the patient comes first (Confirmar, Pedir
 * confirmación) and "Atendida" or "No vino" wait as quiet buttons; once the hour has come, those two lead.
 */
export function panelTierOf(key: VisitActionKey, visit: Pick<VisitActionFacts, "appointmentDate">, now: Date): PanelTier {
  switch (key) {
    case "cancel":
    case "delete":
      return "danger";
    case "notes":
      return "notes";
    case "edit":
    case "openCalendar":
      return "secondary";
    case "attended":
    case "noShow":
      return new Date(visit.appointmentDate).getTime() <= now.getTime() ? "primary" : "secondary";
    default:
      return "primary";
  }
}

/** The panel's buttons grouped by level, each group in the list card's order. */
export function panelActionsOf(keys: readonly VisitActionKey[], visit: Pick<VisitActionFacts, "appointmentDate">, now: Date): Record<PanelTier, readonly VisitActionKey[]> {
  const of = (tier: PanelTier) => keys.filter((key) => panelTierOf(key, visit, now) === tier);
  return { primary: of("primary"), secondary: of("secondary"), danger: of("danger"), notes: of("notes") };
}
