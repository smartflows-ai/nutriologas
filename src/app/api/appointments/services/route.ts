// src/app/api/appointments/services/route.ts
// Services the "Nueva cita" form of /admin/citas can book (ticket #103): the team books any service of a business with
// booking on, not deleted. Neither "visible" nor "customers can book" closes the panel (isBookableByTeam).
// No price: staff does not need it to book, and the form never shows it. Permission "appointments.book".
// POST: a missing service is created from the visit form (plan importadas-mover-google v13, Part 5), by the owner and
// the team, with only a name, a duration, a price and the modality; the rest is fixed by src/lib/quick-service.ts.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { apiError, apiErrorWith } from "@/lib/api-errors";
import { requirePermission } from "@/lib/permission-guard";
import { isBookableByTeam, TEAM_BOOKABLE_WHERE } from "@/lib/bookable";
import { effectiveModes, modalityModeFor } from "@/lib/patient-intake";
import { getVerticalProfile } from "@/lib/vertical-profile";
import { minorsPolicyOf } from "@/lib/minors-policy";
import { DEFAULT_SERVICE_DURATION } from "@/lib/duration-units";
import { QUICK_SERVICE_FIXED, nameTakenAnswer, quickServiceInput, sameNameService } from "@/lib/quick-service";
import { createProductRow } from "@/lib/product-create";
import { rateLimited } from "@/lib/rate-limit";

/** A screen gone wrong must not fill the catalog: quick services per minute per business. */
const QUICK_SERVICES_PER_MINUTE = 20;

// Session-dependent: never pre-rendered at build time.
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const access = await requirePermission("appointments.book");
    if (!access.ok) return access.response;
    const { tenantId } = access;

    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { isBookingEnabled: true, serviceModes: true, vertical: true, minorsPolicy: true },
    });
    if (!tenant) return apiError("tenant_not_found", 404);

    const products = await prisma.product.findMany({
      where: { tenantId, deletedAt: null, ...TEAM_BOOKABLE_WHERE },
      orderBy: { name: "asc" },
      select: { id: true, name: true, durationMinutes: true, itemType: true, requiresBooking: true, visitModes: true },
    });

    const services = products
      .filter((p) => isBookableByTeam(p, tenant))
      .map((p) => ({
        id: p.id,
        name: p.name,
        durationMinutes: p.durationMinutes || DEFAULT_SERVICE_DURATION,
        // IN_PERSON or ONLINE: the form shows it as a fact; ASK: the form asks.
        modalityMode: modalityModeFor(tenant.serviceModes, p.visitModes),
        modalities: effectiveModes(tenant.serviceModes, p.visitModes),
      }));

    return NextResponse.json({
      services,
      usesPets: getVerticalProfile(tenant.vertical, tenant.isBookingEnabled).usesPets,
      // The new-service panel asks the modality only when the business offers both.
      businessModes: tenant.serviceModes,
      // The form warns about minors and asks the companion (#177); it never blocks.
      minorsPolicy: minorsPolicyOf(tenant.minorsPolicy),
    });
  } catch (error) {
    console.error("[GET /api/appointments/services] Error:", error);
    return apiError("internal_error", 500);
  }
}

export async function POST(req: Request) {
  try {
    const access = await requirePermission("appointments.book");
    if (!access.ok) return access.response;
    const { tenantId } = access;
    if (rateLimited(`quick-service:${tenantId}`, QUICK_SERVICES_PER_MINUTE, 60_000)) return apiError("too_many_attempts", 429);

    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { serviceModes: true, isBookingEnabled: true } });
    if (!tenant) return apiError("tenant_not_found", 404);

    const body = await req.json().catch(() => null);
    const input = quickServiceInput(body, tenant.serviceModes);
    if (!input.ok) return apiError(input.error, 400);

    // One service per name in the business (no case, no accents): the panel offers the existing one instead.
    const existing = await prisma.product.findMany({
      where: { tenantId, deletedAt: null, itemType: { not: "PHYSICAL" } },
      select: { id: true, name: true, itemType: true, requiresBooking: true, durationMinutes: true },
    });
    const same = sameNameService(input.value.name, existing);
    if (same) {
      const { error, ...extra } = nameTakenAnswer(same, tenant);
      return apiErrorWith(error, 409, extra);
    }

    const created = await createProductRow(tenantId, { ...input.value, ...QUICK_SERVICE_FIXED }, undefined);
    // Who added it, until the product has a column for that.
    console.info(`[quick-service] tenant=${tenantId} user=${access.session.user.id} role=${access.role} product=${created.id}`);
    return NextResponse.json({ service: { id: created.id, name: created.name } }, { status: 201 });
  } catch (error) {
    console.error("[POST /api/appointments/services] Error:", error);
    return apiError("internal_error", 500);
  }
}
