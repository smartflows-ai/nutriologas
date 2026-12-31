// src/app/api/appointments/[id]/request-confirmation/route.ts
// POST: the team asks the customer of one visit to confirm, by WhatsApp ("appointments.status").
import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/permission-guard";
import { apiError } from "@/lib/api-errors";
import { rateLimited } from "@/lib/rate-limit";
import { requestConfirmation } from "@/lib/reminder-actions";

// Each request is a WhatsApp message: a front desk never needs more, and a runaway loop is stopped.
const REQUESTS_PER_MINUTE = 10;

export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const access = await requirePermission("appointments.status");
  if (!access.ok) return access.response;
  if (rateLimited(`ask-confirm:${access.tenantId}`, REQUESTS_PER_MINUTE, 60_000)) return apiError("too_many_attempts", 429);

  const result = await requestConfirmation(params.id, access.tenantId);
  if (result.status !== "sent") {
    if (result.status === "not_found") return apiError("appointment_not_found", 404);
    if (result.status === "not_requestable") return apiError("confirmation_not_requestable", 409);
    return apiError("confirmation_send_failed", 502);
  }
  // The deadline the customer was told, so the screen says whether the visit will be released.
  return NextResponse.json({ ok: true, releaseAt: result.deadline?.toISOString() ?? null });
}
