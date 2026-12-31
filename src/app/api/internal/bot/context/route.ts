// src/app/api/internal/bot/context/route.ts
// POST: Tenant context for the WhatsApp agent, resolved from the Evolution instance name.
import { priceCopyFor, priceFieldsFor } from "@/lib/price-text";
import { matchStaffItem, redactForBot, hidesDetails } from "@/lib/item-handoff";
import { staffReplyText } from "@/lib/item-handoff-text";
import { loadAssessmentTargets } from "@/lib/assessment-target";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { isInternalKeyValid, resolveBotTenant } from "@/lib/bot";
import { isBookable } from "@/lib/bookable";
import { productKindOf } from "@/lib/product-kind";
import { getCreditStatus } from "@/lib/credits";
import { INTRO_WINDOW_HOURS, buildGreetingReply, introRequired } from "@/lib/greeting";
import { contextPatientView, effectiveModes, intakeNeeds, modalityModeFor, modalityModeOf, type KnownPatient } from "@/lib/patient-intake";
import { agePromptText, patientAgeText } from "@/lib/reminder-messages";
import { patientKeyOf } from "@/lib/patient-key";
import { getKnownPatient } from "@/lib/patients";
import { currencyForTimeZone } from "@/lib/currency";
import { DEFAULT_SERVICE_DURATION } from "@/lib/duration-units";

export async function POST(req: NextRequest) {
  if (!isInternalKeyValid(req)) return Response.json({ error: "No autorizado" }, { status: 401 });

  const { instance, text, customerPhone, remoteJid, remoteJidAlt } = await req.json().catch(() => ({}));
  const bot = await resolveBotTenant(instance);
  if (!bot) return Response.json({ error: "Instancia de WhatsApp no encontrada" }, { status: 404 });

  // Every JID this contact may be stored under (phone JID, and the chat's own or alternative JID).
  const contactJids = [
    typeof customerPhone === "string" && customerPhone ? `${customerPhone}@s.whatsapp.net` : null,
    remoteJid,
    remoteJidAlt,
  ].filter((jid, index, all): jid is string => typeof jid === "string" && jid.includes("@") && all.indexOf(jid) === index);

  // The bot and the owner both store their messages as outgoing (fromMe) messages: any of them counts as an introduction.
  const lastOutgoing = contactJids.length
    ? await prisma.whatsAppMessage.findFirst({
        where: {
          tenantId: bot.tenantId,
          remoteJid: { in: contactJids },
          fromMe: true,
          timestamp: { gte: new Date(Date.now() - INTRO_WINDOW_HOURS * 60 * 60 * 1000) },
        },
        select: { timestamp: true },
      })
    : null;
  const needsIntro = introRequired(lastOutgoing?.timestamp ?? null);
  const greetingReply =
    typeof text === "string" && text
      ? buildGreetingReply({ text, greeting: bot.greeting })
      : null;

  // Is this number already a patient? A known patient is never asked name, age or email again.
  const known = bot.isBookingEnabled
    ? await getKnownPatient(bot.tenantId, patientKeyOf(typeof customerPhone === "string" ? customerPhone : null))
    : null;

  const [products, faqs, creditStatus] = await Promise.all([
    prisma.product.findMany({
      where: { tenantId: bot.tenantId, isActive: true, deletedAt: null },
      select: {
        id: true,
        tenantId: true,
        name: true,
        price: true,
        priceMode: true,
        itemType: true,
        assessmentProductId: true,
        description: true,
        category: true,
        durationMinutes: true,
        requiresBooking: true,
        visitModes: true,
        botHandling: true,
      },
      orderBy: { name: "asc" },
    }),
    prisma.fAQ.findMany({
      where: { tenantId: bot.tenantId, isActive: true },
      select: { question: true, answer: true },
      orderBy: { sortOrder: "asc" },
    }),
    getCreditStatus(bot.tenantId),
  ]);
  // Money of the prices, from the country of the business zone (ticket #120); MXN when the zone is unknown.
  const currency = currencyForTimeZone(bot.timeZone);
  const assessmentTargets = await loadAssessmentTargets({ id: bot.tenantId, isBookingEnabled: bot.isBookingEnabled }, products);

  // The customer named an item a person handles: the workflow passes the chat over and sends this reply, with no model.
  const asked = matchStaffItem(text, products);
  const staffOnlyText = priceCopyFor(bot.messageLanguage).staffOnly;
  const askedDetails =
    !asked
      ? undefined
      : hidesDetails(asked)
        ? undefined
        : { priceText: priceFieldsFor(asked, bot.messageLanguage).priceText, description: asked.description };

  return Response.json({
    tenantId: bot.tenantId,
    tenantName: bot.tenantName,
    // The greeting the business wrote in "Mensajes al cliente", already rendered, or null when it wrote none
    // (fix/greeting-intro-own-only). The agent introduces itself with it; on null the n8n prompt keeps today's
    // sentence with tenantName and privacyUrl, so a business without its own greeting sees no change.
    introText: bot.introText,
    businessInfo: bot.businessInfo,
    ownerName: bot.ownerName,
    locationText: bot.locationText,
    usesPets: bot.usesPets,
    waContext: bot.waContext,
    waTemperature: bot.waTemperature,
    businessHoursText: bot.businessHoursText,
    calendarText: bot.calendarText,
    // The business zone (ticket #111): every time in this context and in the tools is on this clock.
    timeZone: bot.timeZone,
    timeZoneLabel: bot.timeZoneLabel,
    creditExhausted: creditStatus.isExhausted,
    // Plain greeting: the reply to send without the model (null otherwise). introRequired tells the agent
    // whether it must introduce itself in this reply.
    greetingReply,
    introRequired: needsIntro,
    privacyUrl: bot.privacyUrl,
    // Patient registry for this number: what to ask (intake) and how the business sees patients (modalityMode:
    // IN_PERSON, ONLINE, or ASK when the patient chooses). The stored name, age and email are shown to the patient
    // (it is their own number) so they confirm them before booking; email is null when they gave none.
    // A stored name without a surname goes out as null (ticket #128): the prompt then asks for it before booking.
    // age: what the patient said advanced to today (the older script reads it); birthYear: a year, never turned into an
    // age; ageText: what to show back for confirmation, in the business's language (#247).
    patient: patientForAgent(known, bot.timeZone, bot.messageLanguage),
    // #247: the age or the year of birth is optional and asked once, to a NEW patient only (askAge), whatever the
    // minors policy (which is never sent to the agent). agePrompt is the question, ready to say in the business's
    // language; null when nobody has to be asked.
    intake: { ...intakeNeeds(known), ageOptional: true, agePrompt: known === null ? agePromptText(bot.messageLanguage) : null },
    modalityMode: modalityModeOf(bot.serviceModes),
    // Read-only catalog: the agent may quote these prices but cannot change them.
    // bookable = sold by appointment; false means information only (no date, no booking tools).
    // price is null when the price is defined after the assessment: there is no number to quote. priceText is the
    // sentence to use about the price (it already says the final price is confirmed after the assessment).
    // bookInstead: the service to offer and book to learn the price (an on-request service is not booked itself).
    // handling and kind ATENCION_PERSONAL: a person handles it (item-handoff.ts); STAFF_ONLY carries no price.
    itemHandoff: asked
      ? { productId: asked.id, name: asked.name, reply: staffReplyText(bot.messageLanguage, asked.name, bot.staffTitle, askedDetails) }
      : null,
    products: products.map((p) => redactForBot({
      id: p.id,
      name: p.name,
      ...priceFieldsFor(p, bot.messageLanguage),
      bookInstead: assessmentTargets.get(p.id) ?? null,
      currency,
      description: p.description,
      category: p.category,
      durationMinutes: p.durationMinutes ?? DEFAULT_SERVICE_DURATION,
      bookable: isBookable(p, bot),
      // CITA: agendable. INFORMACION: described only. PRODUCTO: physical item, the team sells it through WhatsApp.
      kind: productKindOf({ itemType: p.itemType, bookable: isBookable(p, bot) }),
      // How this service is delivered. IN_PERSON or ONLINE: do not ask, but tell the customer. ASK: the customer chooses.
      modalityMode: isBookable(p, bot) ? modalityModeFor(bot.serviceModes, p.visitModes) : null,
      modalities: isBookable(p, bot) ? effectiveModes(bot.serviceModes, p.visitModes) : [],
    }, p, staffOnlyText)),
    faqs,
  });
}

/** The registered patient as the agent reads it, with the age text in the business's language (#247). */
function patientForAgent(known: KnownPatient | null, zone: string, language: string) {
  const view = contextPatientView(known, new Date(), zone);
  return view.known ? { ...view, ageText: patientAgeText(view, language) } : view;
}
