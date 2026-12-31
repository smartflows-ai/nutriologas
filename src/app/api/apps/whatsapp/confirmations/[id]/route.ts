// src/app/api/apps/whatsapp/confirmations/[id]/route.ts
// POST: the owner confirms a visit or releases it now, instead of waiting for the deadline (ADMIN and STAFF:
// "whatsapp.confirmations"). Same rows as the list (#219): an imported visit is released only when its patient got
// a message asking to confirm; the server refuses it otherwise, not only the screen.
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/permission-guard";
import { apiError } from "@/lib/api-errors";
import { TENANT_PLACE_SELECT, confirmVisit, placeTextOf, releaseVisit } from "@/lib/reminder-actions";
import { planLockResponse } from "@/lib/capability-guard";
import { CONFIRMATION_QUEUE, queueEntry } from "@/lib/confirmation-queue";
import { customerMeetUrl } from "@/lib/short-links";
import { usableTimeZone } from "@/lib/tenant-time-zone";
import { safeAgeOfRow } from "@/lib/age-account";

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
      ...CONFIRMATION_QUEUE,
    },
    select: {
      id: true,
      tenantId: true,
      customerPhone: true,
      customerName: true,
      appointmentDate: true,
      createdAt: true,
      reminderSentAt: true,
      confirmationRequestedAt: true,
      confirmationDeadlineAt: true,
      timeSetAt: true,
      bookingChannel: true,
      externalProvider: true,
      externalEventId: true,
      modality: true,
      meetUrl: true,
      meetShortCode: true,
      whatsappConsentAt: true,
      companionName: true,
      customerAge: true,
      customerBirthYear: true,
      customerAgeStatedOn: true,
      product: { select: { name: true } },
      pet: { select: { name: true } },
      tenant: {
        select: {
          ...TENANT_PLACE_SELECT,
          name: true,
          timeZone: true,
          cancellationTemplate: true,
          confirmedTemplate: true,
          confirmedNoticeEnabled: true,
          minorsPolicy: true,
          reminderLeadMinutes: true, confirmationLeadMinutes: true,
          confirmationRequired: true,
          autoReleaseEnabled: true,
          remindersResumedAt: true,
        },
      },
    },
  });
  if (!visit) return apiError("appointment_not_found", 404);
  const entry = queueEntry(visit, visit.tenant);
  if (!entry) return apiError("appointment_not_found", 404);
  if (parsed.data.action === "release" && !entry.canRelease) return apiError("confirmation_release_not_allowed", 409);

  const action = {
    id: visit.id,
    tenantId: visit.tenantId,
    customerPhone: visit.customerPhone,
    customerName: visit.customerName,
    whatsappConsentAt: visit.whatsappConsentAt,
    appointmentDate: visit.appointmentDate,
    timeSetAt: visit.timeSetAt,
    externalProvider: visit.externalProvider,
    externalEventId: visit.externalEventId,
    bookingChannel: visit.bookingChannel,
    productName: visit.product.name,
    tenantName: visit.tenant.name,
    messageLanguage: visit.tenant.messageLanguage,
    timeZone: usableTimeZone(visit.tenant.timeZone),
    cancellationTemplate: visit.tenant.cancellationTemplate,
    confirmedTemplate: visit.tenant.confirmedTemplate,
    confirmedNoticeEnabled: visit.tenant.confirmedNoticeEnabled,
    petName: visit.pet?.name ?? null,
    modality: visit.modality,
    // The customer gets the short video link of this visit (the real one when the visit has no code).
    meetUrl: customerMeetUrl({ meetUrl: visit.meetUrl, meetShortCode: visit.meetShortCode }, visit.tenant) || null,
    // In person: the address with its directions link (ticket #74).
    locationText: placeTextOf(visit.tenant),
    // The minors line of the confirmation (#177).
    companionName: visit.companionName,
    customerAge: safeAgeOfRow(visit, new Date(), usableTimeZone(visit.tenant.timeZone)),
    minorsPolicy: visit.tenant.minorsPolicy,
  };

  const done = parsed.data.action === "confirm" ? await confirmVisit(action) : (await releaseVisit(action)).released;
  // The visit changed meanwhile (cancelled, confirmed or moved): nothing was done.
  if (!done) return apiError("appointment_not_found", 404);

  return NextResponse.json({ ok: true, action: parsed.data.action });
}
