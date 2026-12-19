// src/lib/calendar-cancel-sweeper.ts
// The 15-minute retry of event removals that failed on cancel, with the locks of plan importadas-mover-google (P11, v5):
// - a business that keeps cancelled events with a color is skipped (in the query, so it never fills the batch);
// - only visits touched in the last 48 hours, and after the business last connected or changed the setting;
// - a Google event is read first: one the app painted (`naCancelledColor`) is never deleted and keeps its link; one
//   that cannot be read is left for a later round; one already gone only clears the link;
// - imported visits are never retried (owner, 2026-12-19): their hour is already free by the cancelled-state rule.
// I/O is injected; the real deps are in the reminders route.
import type { AppProvider } from "@prisma/client";
import { CANCEL_MODE_AT_KEY, cancelSettingOf } from "@/lib/calendar-cancel-mode";
import { CANCEL_MARK } from "@/lib/calendar-cancel-paint";
import { isImported } from "@/lib/calendar-import-rule";

export const SWEEP_WINDOW_MS = 48 * 3_600_000;

export interface SweepConnection {
  readonly tenantId: string;
  readonly provider: string;
  readonly connectedAt: Date;
  readonly metadata: unknown;
}

export interface StuckVisit {
  readonly id: string;
  readonly tenantId: string;
  readonly externalProvider: AppProvider | null;
  readonly externalEventId: string | null;
  readonly bookingChannel: string | null;
  readonly updatedAt: Date;
}

export interface SweepDeps {
  connections(): Promise<SweepConnection[]>;
  /** Cancelled, linked, not imported, not deleted, touched since `since`, of businesses not in `excludeTenants`. */
  stuckVisits(excludeTenants: readonly string[], since: Date): Promise<StuckVisit[]>;
  googleToken(tenantId: string): Promise<string | null>;
  /** The raw Google event, or null when it is gone. Other failures throw. */
  readEvent(token: string, eventId: string): Promise<any | null>;
  /** Today's removal (Google with sendUpdates=all, or Outlook); false when the provider call failed. */
  deleteNative(visit: StuckVisit): Promise<boolean>;
  clearLink(visit: StuckVisit): Promise<void>;
}

function laterOf(a: Date, b: Date): Date {
  return a.getTime() >= b.getTime() ? a : b;
}

/** The earliest `updatedAt` a retry may touch: 48 hours back, the last connection, the last change of the setting. */
export function sweepFloor(connection: { connectedAt: Date; metadata: unknown } | null, now: Date): Date {
  let floor = new Date(now.getTime() - SWEEP_WINDOW_MS);
  if (!connection) return floor;
  floor = laterOf(floor, connection.connectedAt);
  const changed = (connection.metadata as Record<string, unknown> | null)?.[CANCEL_MODE_AT_KEY];
  const changedAt = typeof changed === "string" ? new Date(changed) : null;
  return changedAt && !Number.isNaN(changedAt.getTime()) ? laterOf(floor, changedAt) : floor;
}

const keyOf = (tenantId: string, provider: string | null) => `${tenantId}:${provider ?? ""}`;

/** One round. Returns what was removed and the errors, as the old sweeper did. */
export async function runStuckEventSweep(deps: SweepDeps, now: Date): Promise<{ removed: number; errors: string[] }> {
  const connections = await deps.connections();
  const byKey = new Map(connections.map((c) => [keyOf(c.tenantId, c.provider), c]));
  const keepTenants = connections
    .filter((c) => c.provider === "GOOGLE" && cancelSettingOf(c.metadata).mode === "keep")
    .map((c) => c.tenantId);
  const stuck = await deps.stuckVisits(keepTenants, sweepFloor(null, now));

  let removed = 0;
  const errors: string[] = [];
  for (const visit of stuck) {
    if (isImported(visit) || !visit.externalEventId) continue;
    const floor = sweepFloor(byKey.get(keyOf(visit.tenantId, visit.externalProvider)) ?? null, now);
    if (visit.updatedAt.getTime() < floor.getTime()) continue;
    try {
      if (visit.externalProvider === "GOOGLE") {
        const token = await deps.googleToken(visit.tenantId);
        if (!token) continue;
        const event = await deps.readEvent(token, visit.externalEventId);
        if (!event) {
          await deps.clearLink(visit);
          continue;
        }
        // Painted by the app: kept in the calendar on purpose (P12). The link stays: it frees the hour.
        if (event.extendedProperties?.private?.[CANCEL_MARK]) continue;
      }
      if (await deps.deleteNative(visit)) {
        await deps.clearLink(visit);
        removed++;
      }
    } catch (error: unknown) {
      errors.push(`${visit.id}: ${error instanceof Error ? error.message : "error"}`);
    }
  }
  return { removed, errors };
}
