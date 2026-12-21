// src/app/api/appointments/known-patient/route.ts
// The "Nueva cita" form looks up a phone while it is typed (ticket #103): name, age and email of the latest visit of
// that number in this business (deleted visits skipped), so a known patient is not asked twice.
// Permission "appointments.book"; scoped to the session's business; rate limited per user.
import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/lib/api-errors";
import { requirePermission } from "@/lib/permission-guard";
import { patientKeyOf } from "@/lib/patient-key";
import { getKnownPatient } from "@/lib/patients";
import { ageFieldOf, NO_AGE, safeAgeOf } from "@/lib/age-account";
import { prisma } from "@/lib/db";
import { usableTimeZone } from "@/lib/tenant-time-zone";
import { rateLimited } from "@/lib/rate-limit";

const LOOKUPS_PER_MINUTE = 60;
const MINUTE_MS = 60_000;

// Session-dependent: never pre-rendered at build time.
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const access = await requirePermission("appointments.book");
    if (!access.ok) return access.response;
    const { tenantId, session } = access;

    if (rateLimited(`known-patient:${tenantId}:${session.user.id}`, LOOKUPS_PER_MINUTE, MINUTE_MS)) {
      return apiError("too_many_attempts", 429);
    }

    const key = patientKeyOf(new URL(req.url).searchParams.get("phone"));
    if (!key) return apiError("phone_required", 400);

    const patient = await getKnownPatient(tenantId, key);
    // What the age field of the form shows (#247): the year as it was said, or the age as it was said. The raw stored
    // facts stay on the server.
    // `safeAge` is the lowest age it can mean today, so the form reads an untouched field as the record's age.
    const tenant = patient ? await prisma.tenant.findUnique({ where: { id: tenantId }, select: { timeZone: true } }) : null;
    const stored = patient?.stored ?? NO_AGE;
    const view = patient
      ? { name: patient.name, email: patient.email, age: patient.age, ageField: ageFieldOf(stored), safeAge: safeAgeOf(stored, new Date(), usableTimeZone(tenant?.timeZone)) }
      : null;
    return NextResponse.json({ patient: view }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[GET /api/appointments/known-patient] Error:", error);
    return apiError("internal_error", 500);
  }
}
