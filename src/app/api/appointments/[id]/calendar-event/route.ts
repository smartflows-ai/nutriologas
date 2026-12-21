// src/app/api/appointments/[id]/calendar-event/route.ts
// Ticket #245 (D6, D8): "Crear el evento de nuevo" on a visit made in the app whose Google event is gone (D6), or on an
// imported visit that is alive and has no event (D8: no guest, no video). Owner and staff
// who may move visits ("appointments.reschedule"). No body: everything comes from the stored visit. Only a person's
// press reaches it. The rule lives in src/lib/calendar-native-recreate.ts.
import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-errors";
import { requirePermission } from "@/lib/permission-guard";
import { rateLimited } from "@/lib/rate-limit";
import { recreateNativeEvent } from "@/lib/calendar-native-recreate-sync";

// Each request may create an event in the business's calendar: a person never needs more, and a loop is stopped.
const REQUESTS_PER_MINUTE = 10;

export async function POST(_req: Request, { params }: { params: { id: string } }) {
  try {
    const access = await requirePermission("appointments.reschedule");
    if (!access.ok) return access.response;
    if (rateLimited(`calendar-event:${access.tenantId}`, REQUESTS_PER_MINUTE, 60_000)) return apiError("too_many_attempts", 429);

    const outcome = await recreateNativeEvent(access.tenantId, params.id, new Date());
    if (!outcome.ok) return apiError(outcome.code, outcome.status);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[calendar-event] Could not create the event again:", err instanceof Error ? err.message : "error");
    return apiError("calendar_event_failed", 500);
  }
}
