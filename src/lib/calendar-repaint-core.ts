// src/lib/calendar-repaint-core.ts
// The one-time brush "Pintar mis citas por venir" (plan colores-cita-espejo, part B; owner D2, D9): every upcoming active
// visit of the business that has an event on its primary Google calendar takes the color of its state, with the same
// rules as the paint on confirm (part A). It counts first without writing, then paints one by one with a pause. What is
// already right is not rewritten; a failure is counted and the rest goes on. It never creates an event and never changes
// a time: only the color and our marks are written (`sendUpdates=none`). I/O is injected (deps); the real calls are in
// calendar-repaint-sync.ts, which limits every query by the session's tenant.
//
// Metaphor: the big brush for the first day. It passes once over every card that is coming up; afterwards each card is
// painted by itself when it changes.
import { confirmedColorFor, type CalendarColors } from "@/lib/calendar-event-color";
import { isImported } from "@/lib/calendar-import-rule";
import {
  colorContextOf,
  colorMarksOf,
  confirmColorPatch,
  importedConfirmPatch,
  importedRestPatch,
  nativeRestPatch,
  respectedOwnColor,
  type ColorPatch,
} from "@/lib/visit-own-color";

/** The most visits written in one press: the next press goes on with the rest (what is right is not rewritten). */
export const MAX_REPAINT_PER_RUN = 150;
/** Milliseconds between two writes to Google: one by one, never a burst. */
export const REPAINT_PAUSE_MS = 250;

export const REPAINT_GOOGLE_REQUIRED = "calendar_repaint_google_required";

export interface RepaintVisit {
  readonly id: string;
  readonly status: string;
  readonly appointmentDate: Date;
  readonly externalProvider: string | null;
  readonly externalEventId: string | null;
  readonly bookingChannel: string | null;
  /** The patient's real confirmation (null: not confirmed). The bot books CONFIRMED with no date: the date decides. */
  readonly customerConfirmedAt: Date | null;
}

export interface RepaintSettings {
  readonly colors: CalendarColors;
  readonly handColors: boolean;
  readonly paintImported: boolean;
  readonly brandHex: string | null;
}

export interface RepaintDeps {
  /** This business's visits that may be painted: not deleted, active, still to come. Never another business's. */
  visits(tenantId: string, now: Date): Promise<readonly RepaintVisit[]>;
  settings(tenantId: string): Promise<RepaintSettings>;
  googleToken(tenantId: string): Promise<string | null>;
  /** The raw event on the primary calendar, or null when it is gone (404, 410). Other failures throw. */
  readEvent(token: string, eventId: string): Promise<any | null>;
  writeColor(token: string, eventId: string, patch: ColorPatch): Promise<void>;
  pause(ms: number): Promise<void>;
  log(message: string): void;
}

/** What the count says: `total` is what a press would paint (`confirmed` + `scheduled`). */
export interface RepaintCount {
  readonly total: number;
  readonly confirmed: number;
  readonly scheduled: number;
  readonly keptOwnColor: number;
  readonly importedExcluded: number;
}

export interface RepaintResult {
  readonly painted: number;
  readonly alreadyOk: number;
  readonly skipped: number;
  readonly failed: number;
}

export type RepaintPlan =
  | { readonly kind: "paint"; readonly state: "confirmed" | "scheduled"; readonly patch: ColorPatch }
  | { readonly kind: "ok" }
  | { readonly kind: "kept" }
  | { readonly kind: "skip" };

const ACTIVE = new Set(["PENDING", "CONFIRMED"]);

/** Active, still to come, with an event on the primary Google calendar. Outlook and visits with no event never. */
export function isRepaintable(visit: RepaintVisit, now: Date): boolean {
  return (
    ACTIVE.has(visit.status) &&
    visit.appointmentDate.getTime() > now.getTime() &&
    visit.externalProvider === "GOOGLE" &&
    !!visit.externalEventId
  );
}

/** An all-day event has a date and no time: it holds no hour and is never painted. */
function isAllDay(event: any): boolean {
  return !!event?.start?.date && !event?.start?.dateTime;
}

/** What the brush does with one visit and its event: pure. */
export function planRepaint(visit: RepaintVisit, event: any | null, settings: RepaintSettings): RepaintPlan {
  if (!event || event.status === "cancelled" || isAllDay(event)) return { kind: "skip" };
  const marks = colorMarksOf(event);
  const ctx = colorContextOf(settings.colors, settings.handColors);
  if (respectedOwnColor(marks, ctx)) return { kind: "kept" };
  const confirmed = visit.customerConfirmedAt !== null;
  const imported = isImported(visit);
  const ours = confirmedColorFor(settings.brandHex, settings.colors);
  const restColorId = settings.colors.eventColorId;
  const patch = confirmed
    ? imported
      ? importedConfirmPatch(marks, { confirmed: true, ours, paintImported: settings.paintImported, ctx })
      : confirmColorPatch(marks, ours, true, ctx)
    : imported
      ? importedRestPatch(marks, { restColorId, ctx })
      : nativeRestPatch(marks, { restColorId, ctx });
  return patch ? { kind: "paint", state: confirmed ? "confirmed" : "scheduled", patch } : { kind: "ok" };
}

/** The visits the brush looks at, soonest first, and how many imported ones the switch leaves out. */
async function candidatesOf(deps: RepaintDeps, tenantId: string, now: Date, settings: RepaintSettings) {
  const upcoming = (await deps.visits(tenantId, now)).filter((v) => isRepaintable(v, now));
  const sorted = [...upcoming].sort((a, b) => a.appointmentDate.getTime() - b.appointmentDate.getTime());
  const included = sorted.filter((v) => settings.paintImported || !isImported(v));
  return { included, importedExcluded: sorted.length - included.length };
}

async function tokenOrThrow(deps: RepaintDeps, tenantId: string): Promise<string> {
  const token = await deps.googleToken(tenantId);
  if (!token) throw new Error(REPAINT_GOOGLE_REQUIRED);
  return token;
}

/** The count of part B step 1: reads Google, writes nothing. A read that fails is left out of the count. */
export async function countRepaintCore(deps: RepaintDeps, tenantId: string, now: Date): Promise<RepaintCount> {
  const token = await tokenOrThrow(deps, tenantId);
  const settings = await deps.settings(tenantId);
  const { included, importedExcluded } = await candidatesOf(deps, tenantId, now, settings);
  let confirmed = 0;
  let scheduled = 0;
  let keptOwnColor = 0;
  for (const visit of included) {
    try {
      const plan = planRepaint(visit, await deps.readEvent(token, visit.externalEventId as string), settings);
      if (plan.kind === "kept") keptOwnColor += 1;
      if (plan.kind === "paint" && plan.state === "confirmed") confirmed += 1;
      if (plan.kind === "paint" && plan.state === "scheduled") scheduled += 1;
    } catch (err) {
      deps.log(`[calendar-repaint] Could not read an event for the count: ${err instanceof Error ? err.message : "error"}`);
    }
  }
  return { total: confirmed + scheduled, confirmed, scheduled, keptOwnColor, importedExcluded };
}

/** Part B step 2: paints one by one. Never throws for a single event: it is counted and the rest goes on. */
export async function runRepaintCore(deps: RepaintDeps, tenantId: string, now: Date): Promise<RepaintResult> {
  const token = await tokenOrThrow(deps, tenantId);
  const settings = await deps.settings(tenantId);
  const { included } = await candidatesOf(deps, tenantId, now, settings);
  let painted = 0;
  let alreadyOk = 0;
  let skipped = 0;
  let failed = 0;
  let written = 0;
  for (const visit of included) {
    if (written >= MAX_REPAINT_PER_RUN) break;
    try {
      const plan = planRepaint(visit, await deps.readEvent(token, visit.externalEventId as string), settings);
      if (plan.kind === "ok") alreadyOk += 1;
      else if (plan.kind === "kept" || plan.kind === "skip") skipped += 1;
      else {
        written += 1;
        try {
          await deps.writeColor(token, visit.externalEventId as string, plan.patch);
          painted += 1;
        } finally {
          await deps.pause(REPAINT_PAUSE_MS);
        }
      }
    } catch (err) {
      failed += 1;
      deps.log(`[calendar-repaint] Could not paint an event: ${err instanceof Error ? err.message : "error"}`);
    }
  }
  return { painted, alreadyOk, skipped, failed };
}
