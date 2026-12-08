// src/app/api/apps/whatsapp/confirmations/[id]/route.ts
// POST: the owner confirms a visit or releases it now, instead of waiting for the deadline (ADMIN and STAFF:
// "whatsapp.confirmations").
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/permission-guard";
import { apiError } from "@/lib/api-errors";
import { TENANT_PLACE_SELECT, confirmVisit, placeTextOf, releaseVisit } from "@/lib/reminder-actions";
import { planLockResponse } from "@/lib/capability-guard";
import { AWAITING_CONFIRMATION } from "@/lib/reminders";
import { customerMeetUrl } from "@/lib/short-links";
import { usableTimeZone } from "@/lib/tenant-time-zone";

const bodySchema = z.object({ action: z.enum(["confirm", "release"]) });

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const access = await requirePermission("whatsapp.confirmations");
  if (!access.ok) return access.response;

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError("reminder_settings_invalid", 400);

  const { tenantId } = access;
  const denied = await planLockResponse(tenantId, "confirmations");
  if (denied) return denied;
  const visit = await prisma.appointment.findFirst({
    where: {
      id: params.id,
      tenantId,
      deletedAt: null,
      ...AWAITING_CONFIRMATION,
    },
    select: {
      id: true,
      tenantId: true,
      customerPhone: true,
      customerName: true,
      appointmentDate: true,
      bookingChannel: true,
      externalProvider: true,
      externalEventId: true,
      modality: true,
      meetUrl: true,
      meetShortCode: true,
      whatsappConsentAt: true,
      companionName: true,
      customerAge: true,
      product: { select: { name: true } },
      tenant: { select: { ...TENANT_PLACE_SELECT, name: true, timeZone: true, cancellationTemplate: true, minorsPolicy: true } },
    },
  });
  if (!visit) return apiError("appointment_not_found", 404);

  const action = {
    id: visit.id,
    tenantId: visit.tenantId,
    customerPhone: visit.customerPhone,
    customerName: visit.customerName,
    whatsappConsentAt: visit.whatsappConsentAt,
    appointmentDate: visit.appointmentDate,
    externalProvider: visit.externalProvider,
    externalEventId: visit.externalEventId,
    bookingChannel: visit.bookingChannel,
    productName: visit.product.name,
    tenantName: visit.tenant.name,
    messageLanguage: visit.tenant.messageLanguage,
    timeZone: usableTimeZone(visit.tenant.timeZone),
    cancellationTemplate: visit.tenant.cancellationTemplate,
    modality: visit.modality,
    // The customer gets the short video link of this visit (the real one when the visit has no code).
    meetUrl: customerMeetUrl({ meetUrl: visit.meetUrl, meetShortCode: visit.meetShortCode }, visit.tenant) || null,
    // In person: the address with its directions link (ticket #74).
    locationText: placeTextOf(visit.tenant),
    // The minors line of the confirmation (#177).
    companionName: visit.companionName,
    customerAge: visit.customerAge,
    minorsPolicy: visit.tenant.minorsPolicy,
  };

  if (parsed.data.action === "confirm") await confirmVisit(action);
  else await releaseVisit(action);

  return NextResponse.json({ ok: true, action: parsed.data.action });
}
