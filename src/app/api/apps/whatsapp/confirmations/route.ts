// src/app/api/apps/whatsapp/confirmations/route.ts
// GET: visits waiting for the customer's confirmation after a reminder (ADMIN and STAFF: "whatsapp.confirmations"),
// plus the imported visits that got no message (#219). Each row says whether it is imported and may be released.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/permission-guard";
import { apiError } from "@/lib/api-errors";
import { CONFIRMATION_QUEUE, deadlineShown, queueEntry } from "@/lib/confirmation-queue";
import { planLockResponse } from "@/lib/capability-guard";

export async function GET() {
  const access = await requirePermission("whatsapp.confirmations");
  if (!access.ok) return access.response;

  const { tenantId } = access;
  const denied = await planLockResponse(tenantId, "confirmations");
  if (denied) return denied;
  const now = new Date();
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { confirmationDeadlineMinutes: true, reminderLeadMinutes: true, confirmationLeadMinutes: true, confirmationRequired: true, autoReleaseEnabled: true, remindersResumedAt: true },
  });
  if (!tenant) return apiError("tenant_not_found", 404);

  const visits = await prisma.appointment.findMany({
    where: {
      tenantId,
      deletedAt: null,
      ...CONFIRMATION_QUEUE,
      appointmentDate: { gt: now },
    },
    select: {
      id: true,
      customerName: true,
      customerPhone: true,
      appointmentDate: true,
      durationMinutes: true,
      reminderSentAt: true,
      confirmationRequestedAt: true,
      confirmationDeadlineAt: true,
      createdAt: true,
      bookingChannel: true,
      product: { select: { name: true } },
    },
    orderBy: { appointmentDate: "asc" },
    take: 100,
  });

  const rows = visits.flatMap((v) => {
    const entry = queueEntry(v, tenant);
    return entry ? [{ v, entry }] : [];
  });

  return NextResponse.json({
    deadlineMinutes: tenant.confirmationDeadlineMinutes,
    items: rows.map(({ v, entry }) => ({
      id: v.id,
      customerName: v.customerName,
      customerPhone: v.customerPhone,
      service: v.product.name,
      appointmentDate: v.appointmentDate.toISOString(),
      durationMinutes: v.durationMinutes,
      reminderSentAt: v.reminderSentAt?.toISOString() ?? null,
      // The deadline the customer was told. None: the app never releases the visit.
      releaseAt: deadlineShown(entry, v)?.toISOString() ?? null,
      note: entry.note,
      canRelease: entry.canRelease,
    })),
  });
}
