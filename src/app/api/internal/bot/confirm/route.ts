// src/app/api/internal/bot/confirm/route.ts
// POST: The customer answered a request to confirm. Body: { instance, customerPhone, text? }.
// With text (the chat flow, before the agent): a clear "sí" confirms the visit that is waiting, unless we wrote
// something else since our last automatic message. Without text (the agent's confirm tool, an explicit request): the
// waiting visit, or else the next unconfirmed one, so a customer can confirm before being asked. With two or more
// candidates nothing is confirmed: the customer is asked which one and answers with its number or "todas".
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { isInternalKeyValid, resolveBotTenant, ACTIVE_APPOINTMENT_STATUSES } from "@/lib/bot";
import { patientKeyOf } from "@/lib/patient-key";
import { clinicLongDate, clinicTime, customerTexts, placeText, renderTemplate, usableTemplate, withLocation, withMeetingLink } from "@/lib/reminder-messages";
import { hasLocationTag } from "@/lib/reminder-template-rules";
import { TENANT_PLACE_SELECT, markConfirmed, placeTextOf } from "@/lib/reminder-actions";
import { confirmationState, pickVisitsToConfirm } from "@/lib/confirmation-state";
import { isQuestionAbout, parseChoice, whichVisitQuestion, type ChoiceLabel } from "@/lib/confirmation-choice";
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
      customerName: true,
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

  const owner = await prisma.tenant.findUnique({ where: { id: bot.tenantId }, select: { messageLanguage: true } });
  const choiceTexts = customerTexts(owner?.messageLanguage ?? "es");
  // Who each visit is for is written only when it tells them apart.
  const names = new Set(visits.map((v) => v.pet?.name ?? v.customerName ?? ""));
  const labelOf = (v: (typeof visits)[number]): ChoiceLabel => ({
    date: clinicLongDate(v.appointmentDate, owner?.messageLanguage ?? "es", bot.timeZone),
    time: clinicTime(v.appointmentDate, owner?.messageLanguage ?? "es", bot.timeZone),
    service: v.product.name,
    who: names.size > 1 ? v.pet?.name ?? v.customerName : null,
  });
  const lastSaid = await prisma.whatsAppMessage.findFirst({
    where: { tenantId: bot.tenantId, fromMe: true, remoteJid: { contains: key.slice(-10) } },
    orderBy: { timestamp: "desc" },
    select: { content: true },
  });
  // Is our last message the question, and is this its answer? It asks either about the waiting visits or about all.
  const asked = [waiting, visits].find((list) => isQuestionAbout(lastSaid?.content, list.map(labelOf), choiceTexts));
  const chosen = !explicit && asked ? parseChoice(text, asked.length) : null;

  let picked: typeof visits;
  if (chosen && asked) {
    picked = chosen.map((i) => asked[i]);
  } else {
    // Nothing waiting for an answer: a chat message goes to the bot agent as usual.
    if (!explicit && waiting.length === 0) return Response.json({ handled: false });
    if (!explicit && !isClearConfirmation(text)) return Response.json({ handled: false, awaiting: true });
    if (!explicit) {
      // Our own reminder of another visit is not "something else": the newest automatic message counts.
      const sent = await prisma.appointment.aggregate({
        where: { tenantId: bot.tenantId, patientKey: key, deletedAt: null },
        _max: { reminderSentAt: true, confirmationRequestedAt: true },
      });
      const since = Math.max(sent._max.reminderSentAt?.getTime() ?? 0, sent._max.confirmationRequestedAt?.getTime() ?? 0);
      if (await wroteSince(bot.tenantId, key, new Date(since))) return Response.json({ handled: false, awaiting: true });
    }
    const candidates = pickVisitsToConfirm(visits, { explicit, answeredSomethingElse: false });
    const open = explicit && waiting.length === 0 ? visits : candidates;
    if (open.length > 1) {
      const question = whichVisitQuestion(open.map(labelOf), choiceTexts);
      return Response.json({ handled: true, confirmed: false, needsChoice: true, reply: question });
    }
    picked = candidates;
  }

  const confirmed: typeof picked = [];
  for (const visit of picked) {
    if (await markConfirmed(bot.tenantId, visit.id, now)) confirmed.push(visit);
  }
  if (confirmed.length === 0) return Response.json({ handled: false, awaiting: waiting.length > 0 });

  const tenant = await prisma.tenant.findUnique({ where: { id: bot.tenantId }, select: { ...TENANT_PLACE_SELECT, name: true, ownerName: true, confirmedTemplate: true } });
  const language = tenant?.messageLanguage ?? "es";
  const texts = customerTexts(language);

  // The customer gets the short video link of each visit, not the real one.
  const forCustomer = confirmed.map((v) =>
    tenant ? { ...v, meetUrl: customerMeetUrl({ meetUrl: v.meetUrl, meetShortCode: v.meetShortCode }, tenant) || null } : v,
  );
  const line = (v: (typeof forCustomer)[number]) =>
    `- ${clinicLongDate(v.appointmentDate, language, bot.timeZone)}, ${clinicTime(v.appointmentDate, language, bot.timeZone)}: ${v.product.name}${v.pet ? ` (${v.pet.name})` : ""}`;
  // One visit: the business's own "cita confirmada" text when it wrote one that can be sent, the default reply otherwise.
  // A text that places the address or the video link itself ([Ubicación]) gets it there, and nothing is added twice.
  const one = forCustomer.length === 1 ? forCustomer[0] : null;
  const ownSource = usableTemplate(tenant?.confirmedTemplate, "confirmed", texts.confirmedReply, (problem) =>
    console.warn(`[confirm] stored confirmed text ignored (${problem}) for tenant ${bot.tenantId}; default used`),
  );
  const renderOne = (source: string): string =>
    one
      ? renderTemplate(source, {
          servicio: one.product.name,
          fecha: clinicLongDate(one.appointmentDate, language, bot.timeZone),
          hora: clinicTime(one.appointmentDate, language, bot.timeZone),
          zona: timeZoneLabel(bot.timeZone, language),
          negocio: tenant?.name ?? "",
          responsable: tenant?.ownerName,
          nombre: one.customerName,
          mascota: one.pet?.name,
          ubicacion: placeText(one, tenant ? placeTextOf(tenant) : null),
        })
      : "";
  const ownText = renderOne(ownSource);
  const usesOwnPlace = one !== null && ownSource !== texts.confirmedReply && hasLocationTag(ownSource) && ownText.trim() !== "";
  const singleText = one ? (ownText.trim() ? ownText : renderOne(texts.confirmedReply)) : "";
  const body =
    one
      ? usesOwnPlace
        ? singleText
        : withMeetingLink(singleText, one, language)
      : [
          texts.confirmedManyIntro.replace("{count}", String(forCustomer.length)),
          forCustomer.map((v) => withMeetingLink(line(v), v, language)).join("\n"),
          texts.confirmedManyFooter,
        ].join("\n\n");
  // In person: the address with its directions link, like the reminder (ticket #74), once.
  const inPerson = forCustomer.find((v) => v.modality !== "ONLINE");
  const reply = inPerson && !usesOwnPlace ? withLocation(body, inPerson, tenant ? placeTextOf(tenant) : null, language) : body;

  return Response.json({
    handled: true,
    confirmed: true,
    reply,
    appointmentId: confirmed[0].id,
    appointmentIds: confirmed.map((v) => v.id),
  });
}
