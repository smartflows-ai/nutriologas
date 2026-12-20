// src/app/api/appointments/[id]/calendar-color/route.ts
// "Color" in the visit panel (plan color-de-cita v3; owner, 2026-12-20): paints the visit's Google event with the color
// chosen, or takes its own color away ({ colorId: null }). Owner and staff who may move visits
// ("appointments.reschedule"). The visit and its event come from the database, never from the body. The rule lives in
// src/lib/visit-own-color-core.ts.
import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-errors";
import { requirePermission } from "@/lib/permission-guard";
import { rateLimited } from "@/lib/rate-limit";
import { colorChoiceInput } from "@/lib/visit-own-color-core";
import { setOwnColor } from "@/lib/visit-own-color-sync";

// Each request writes to the business's calendar: a person never needs more, and a runaway loop is stopped.
const REQUESTS_PER_MINUTE = 20;

export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const access = await requirePermission("appointments.reschedule");
    if (!access.ok) return access.response;
    if (rateLimited(`calendar-color:${access.tenantId}`, REQUESTS_PER_MINUTE, 60_000)) return apiError("too_many_attempts", 429);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return apiError("calendar_color_invalid", 400);
    }
    const input = colorChoiceInput(body);
    if (!input.ok) return apiError("calendar_color_invalid", 400);

    const outcome = await setOwnColor(access.tenantId, params.id, input.colorId, new Date());
    if (!outcome.ok) return apiError(outcome.code, outcome.status);
    return NextResponse.json({ ok: true, calendarColor: outcome.calendarColor });
  } catch (err) {
    console.error("[calendar-color] Could not change the color:", err instanceof Error ? err.message : "error");
    return apiError("calendar_color_failed", 500);
  }
}
