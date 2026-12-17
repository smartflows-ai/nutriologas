// src/app/api/internal/bot/confirm/route.ts
// POST: The customer answered a request to confirm. Body: { instance, customerPhone, text? }.
// With text (the chat flow, before the agent): a clear "sí" confirms every visit that is waiting, unless we wrote
// something else since we asked. Without text (the agent's confirm tool, an explicit request): the waiting visits, or
// else the next unconfirmed one, so a customer who booked on the website can confirm before the reminder.
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { isInternalKeyValid, resolveBotTenant, ACTIVE_APPOINTMENT_STATUSES } from "@/lib/bot";
import { patientKeyOf } from "@/lib/patient-key";
import { clinicLongDate, clinicTime, customerTexts, renderTemplate, withLocation, withMeetingLink } from "@/lib/reminder-messages";
import { TENANT_PLACE_SELECT, markConfirmed, placeTextOf } from "@/lib/reminder-actions";
import { confirmationState, pickVisitsToConfirm } from "@/lib/confirmation-state";
import { isClearConfirmation } from "@/lib/confirmation-words";
import { customerMeetUrl } from "@/lib/short-links";
import { timeZoneLabel } from "@/lib/time-zones";

// Our own reminder is echoed back into the chat around the moment it is recorded as sent.
const ECHO_TOLERANCE_MS = 2 * 60_000;

/** Did we write anything to this customer after asking them to confirm? Unknown chats (no phone) count as no. */
async function wroteSince(tenantId: string, patientKey: string, since: Date): Promise<boolean> {
  const later = await prisma.whatsAppMessage.findFirst({
    where: {
      tenantId,
      fromMe: true,
      remoteJid: { contains: patientKey.slice(-10) },
      timestamp: { gt: new Date(since.getTime() + ECHO_TOLERANCE_MS) },
    },
    select: { id: true },
  });
  return later !== null;
}

export async function POST(req: NextRequest) {
  if (!isInternalKeyValid(req)) return Response.json({ error: "No autorizado" }, { status: 401 });

  const { instance, customerPhone, text } = await req.json().catch(() => ({}));
  const bot = await resolveBotTenant(instance);
  if (!bot) return Response.json({ error: "Instancia de WhatsApp no encontrada" }, { status: 404 });

  const key = patientKeyOf(customerPhone);
  if (!key) return Response.json({ handled: false });

  const now = new Date();
  const visits = await prisma.appointment.findMany({
    where: {
      tenantId: bot.tenantId,
      patientKey: key,
      deletedAt: null,
      status: { in: [...ACTIVE_APPOINTMENT_STATUSES] },
      customerConfirmedAt: null,
      autoReleasedAt: null,
      appointmentDate: { gt: now },
    },
    orderBy: { appointmentDate: "asc" },
    select: {
      id: true,
      appointmentDate: true,
      modality: true,
      meetUrl: true,
      meetShortCode: true,
      customerConfirmedAt: true,
      confirmationRequestedAt: true,
      autoReleasedAt: true,
      product: { select: { name: true } },
      pet: { select: { name: true } },
    },
  });

  const explicit = typeof text !== "string";
  const waiting = visits.filter((v) => confirmationState(v) === "waiting");
  // Nothing waiting for an answer: a chat message goes to the bot agent as usual.
  if (!explicit && waiting.length === 0) return Response.json({ handled: false });
  if (!explicit && !isClearConfirmation(text)) return Response.json({ handled: false, awaiting: true });

  const answeredSomethingElse =
    !explicit &&
    (await wroteSince(bot.tenantId, key, new Date(Math.max(...waiting.map((v) => v.confirmationRequestedAt!.getTime())))));
  const picked = pickVisitsToConfirm(visits, { explicit, answeredSomethingElse });

  const confirmed: typeof picked = [];
  for (const visit of picked) {
    if (await markConfirmed(bot.tenantId, visit.id, now)) confirmed.push(visit);
  }
  if (confirmed.length === 0) return Response.json({ handled: false, awaiting: waiting.length > 0 });

  const tenant = await prisma.tenant.findUnique({ where: { id: bot.tenantId }, select: { ...TENANT_PLACE_SELECT, name: true, ownerName: true } });
  const language = tenant?.messageLanguage ?? "es";
  const texts = customerTexts(language);

  // The customer gets the short video link of each visit, not the real one.
  const forCustomer = confirmed.map((v) =>
    tenant ? { ...v, meetUrl: customerMeetUrl({ meetUrl: v.meetUrl, meetShortCode: v.meetShortCode }, tenant) || null } : v,
  );
  const line = (v: (typeof forCustomer)[number]) =>
    `- ${clinicLongDate(v.appointmentDate, language, bot.timeZone)}, ${clinicTime(v.appointmentDate, language, bot.timeZone)}: ${v.product.name}${v.pet ? ` (${v.pet.name})` : ""}`;
  const body =
    forCustomer.length === 1
      ? withMeetingLink(
          renderTemplate(texts.confirmedReply, {
            servicio: forCustomer[0].product.name,
            fecha: clinicLongDate(forCustomer[0].appointmentDate, language, bot.timeZone),
            hora: clinicTime(forCustomer[0].appointmentDate, language, bot.timeZone),
            zona: timeZoneLabel(bot.timeZone, language),
            negocio: tenant?.name ?? "",
            responsable: tenant?.ownerName,
          }),
          forCustomer[0],
          language,
        )
      : [
          texts.confirmedManyIntro.replace("{count}", String(forCustomer.length)),
          forCustomer.map((v) => withMeetingLink(line(v), v, language)).join("\n"),
          texts.confirmedManyFooter,
        ].join("\n\n");
  // In person: the address with its directions link, like the reminder (ticket #74), once.
  const inPerson = forCustomer.find((v) => v.modality !== "ONLINE");
  const reply = inPerson ? withLocation(body, inPerson, tenant ? placeTextOf(tenant) : null, language) : body;

  return Response.json({
    handled: true,
    confirmed: true,
    reply,
    appointmentId: confirmed[0].id,
    appointmentIds: confirmed.map((v) => v.id),
  });
}
