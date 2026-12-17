// src/app/api/internal/bot/my-appointments/route.ts
// POST: Upcoming active appointments for one WhatsApp customer: their own and the ones they booked for others.
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { ACTIVE_APPOINTMENT_STATUSES, isInternalKeyValid, resolveBotTenant } from "@/lib/bot";
import { visitsOfSender } from "@/lib/patient-intake";
import { patientKeyOf } from "@/lib/patient-key";
import { botVisitView } from "@/lib/bot-visit-view";
import { confirmationState, shownStatusOf } from "@/lib/confirmation-state";

export async function POST(req: NextRequest) {
  if (!isInternalKeyValid(req)) return Response.json({ error: "No autorizado" }, { status: 401 });

  const { instance, customerPhone } = await req.json().catch(() => ({}));
  const bot = await resolveBotTenant(instance);
  if (!bot) return Response.json({ error: "Instancia de WhatsApp no encontrada" }, { status: 404 });
  if (!customerPhone) return Response.json({ error: "customerPhone es requerido" }, { status: 400 });

  const appointments = await prisma.appointment.findMany({
    where: {
      tenantId: bot.tenantId,
      deletedAt: null,
      // The person writing: their own visits and the ones they booked for others (recommended by them).
      ...visitsOfSender(String(customerPhone)),
      status: { in: [...ACTIVE_APPOINTMENT_STATUSES] },
      appointmentDate: { gte: new Date() },
    },
    select: {
      id: true,
      appointmentDate: true,
      durationMinutes: true,
      status: true,
      customerConfirmedAt: true,
      confirmationRequestedAt: true,
      autoReleasedAt: true,
      modality: true,
      meetUrl: true,
      meetShortCode: true,
      customerName: true,
      referredByKey: true,
      product: { select: { name: true } },
      pet: { select: { name: true } },
    },
    orderBy: { appointmentDate: "asc" },
    take: 10,
  });

  return Response.json({
    appointments: appointments.map((a) => ({
      appointmentId: a.id,
      serviceName: a.product.name,
      petName: a.pet?.name ?? null,
      // Business time with weekday and zone name, and the video link or the address (never both): startsAt, date, time,
      // weekday, timeZone, timeZoneLabel, modality, meetLink, location.
      ...botVisitView(a, bot),
      durationMinutes: a.durationMinutes,
      // CONFIRMED only with a real confirmation, so the assistant never says so before.
      status: shownStatusOf(a),
      confirmation: confirmationState(a),
      // A visit the person booked for someone else: the bot names who it is for.
      forOtherPerson: !!a.referredByKey && a.referredByKey === patientKeyOf(String(customerPhone)),
      patientName: a.customerName,
    })),
  });
}
