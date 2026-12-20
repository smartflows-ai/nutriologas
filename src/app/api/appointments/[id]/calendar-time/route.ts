// src/app/api/appointments/[id]/calendar-time/route.ts
// Ticket #225 (owner, 2026-12-20): "Regresar tu calendario a la hora de la cita" on an event that no longer matches
// its imported visit. Owner and staff who may move visits ("appointments.reschedule"). No body: the time written is
// the visit's stored one. The rule lives in src/lib/calendar-time-restore.ts.
import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-errors";
import { requirePermission } from "@/lib/permission-guard";
import { rateLimited } from "@/lib/rate-limit";
import { restoreCalendarTime } from "@/lib/calendar-time-restore-sync";

// Each request writes to the business's calendar: a person never needs more, and a runaway loop is stopped.
const REQUESTS_PER_MINUTE = 10;

export async function POST(_req: Request, { params }: { params: { id: string } }) {
  try {
    const access = await requirePermission("appointments.reschedule");
    if (!access.ok) return access.response;
    if (rateLimited(`calendar-time:${access.tenantId}`, REQUESTS_PER_MINUTE, 60_000)) return apiError("too_many_attempts", 429);

    const outcome = await restoreCalendarTime(access.tenantId, params.id, new Date());
    if (!outcome.ok) return apiError(outcome.code, outcome.status);
    return NextResponse.json({ ok: true, linkCleared: outcome.linkCleared });
  } catch (err) {
    console.error("[calendar-time] Could not put the event back:", err instanceof Error ? err.message : "error");
    return apiError("calendar_time_failed", 500);
  }
}
