// src/app/api/internal/bot/book/route.ts
// POST: Book an appointment for the WhatsApp customer. Creates the Appointment row first,
// then mirrors it to the tenant's Google Calendar when connected.
//
// Two request versions share this route:
// - legacy (no `intake` field): name and a valid email are required, no age or modality. Used by workflows that
//   have not been re-imported yet.
// - intake "v2": a known patient (the number already booked here) is never asked anything again; a new patient
//   needs name and age; the email is optional (without it no calendar invitation is sent); the modality (in
//   person or online) is resolved from the business setting or the patient's choice.
// Both apply the business's minors policy (#177) on the age that counts: the one sent, or else the stored one.
import { loadAssessmentTargets } from "@/lib/assessment-target";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { createAppointment } from "@/lib/appointments-service";
import { botSlotTakenBody } from "@/lib/free-slots";
import { buildCalendarText } from "@/lib/appointment-calendar-text";
import { buildSlot, formatSlotTime, isInternalKeyValid, resolveBotTenant } from "@/lib/bot";
import { clinicWeekdayOf } from "@/lib/clinic-time";
import { isBookable } from "@/lib/bookable";
import { needsStaff } from "@/lib/item-handoff";
import { needsStaffBody } from "@/lib/item-handoff-data";
import { cleanPetName } from "@/lib/pets";
import { patientKeyOf } from "@/lib/patient-key";
import { getKnownPatient } from "@/lib/patients";
import { isPlausibleFullName } from "@/lib/full-name";
import { cleanSenderName, guestEmailFor, isOtherPersonsName, maskPhone, mergePatient, missingIntake, referralOf, resolveBookingPhone, resolveModality, resolveVisitAge, effectiveModes, type Modality } from "@/lib/patient-intake";
import { customerMeetUrl } from "@/lib/short-links";
import { checkVisitLimit, handOffOverLimit } from "@/lib/booking-limit-data";
import { serviceNotFoundBody } from "@/lib/service-ref";
import { findServiceForBot } from "@/lib/service-ref-data";
import { visitLimitBody } from "@/lib/booking-limit";
import { decideMinors } from "@/lib/minors-policy";
import { botRuleNotice, minorsRefusalBody } from "@/lib/minors-booking";
import { safeAgeOf, type StoredAge } from "@/lib/age-account";
import { minorsRuleText } from "@/lib/reminder-messages";
import { handOffMinorsNotServed } from "@/lib/minors-booking-data";
import { DEFAULT_SERVICE_DURATION } from "@/lib/duration-units";

/** The age or year the agent sent cannot be read (#247): ask once more or book without it, never guess. */
function invalidAgeResponse(): Response {
  return Response.json(
    {
      success: false,
      error: "invalid_age_or_year",
      message:
        "La edad o el año de nacimiento no es válido (la edad va de 0 a 120; el año, de 1900 al año actual). Pídelo una vez más, o agenda sin ese dato: es opcional. Envía el año de nacimiento en customerBirthYear, tal como lo dijo la persona, sin calcular nada.",
    },
    { status: 400 }
  );
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface PatientData {
  name: string;
  email: string | null;
  /** What a new visit stores about the age (#247): an age with its date, or a birth year. */
  ageFacts: StoredAge;
  /** The lowest age the person can have today, or null with no data: the one the minors rule reads. */
  safeAge: number | null;
  modality: Modality | null;
}

export async function POST(req: NextRequest) {
  if (!isInternalKeyValid(req)) return Response.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const { instance, productId, date, time, customerName, customerPhone, customerEmail, customerAge, customerBirthYear, modality, notes, petName, petSpecies, intake, patientPhone, senderName, serviceName, companionName } = body;
  const isV2 = intake === "v2";
  // One instant for every age decision of this request, so the stored age, the safe age and the date it was said on
  // cannot fall on different days near midnight.
  const now = new Date();

  const bot = await resolveBotTenant(instance);
  if (!bot) return Response.json({ error: "Instancia de WhatsApp no encontrada" }, { status: 404 });

  if ((!productId && !serviceName) || !date || !time || !customerPhone || (!isV2 && !customerName)) {
    return Response.json(
      { success: false, error: "Faltan datos: productId, date, time, customerName, customerPhone" },
      { status: 400 }
    );
  }

  // Who the visit is for: the number that writes, or another person's own number when the customer books for
  // someone else (intake v2). The visit, the history and the reminders follow that number.
  let visitPhone = String(customerPhone);
  if (isV2) {
    const booking = resolveBookingPhone(String(customerPhone), patientPhone, bot.businessPhones);
    if (!booking.ok) {
      const message =
        booking.error === "business_phone"
          ? "Ese es el numero del negocio, no del paciente: pide el numero de WhatsApp del paciente con lada."
          : "El numero de WhatsApp del paciente no parece valido: pidelo de nuevo con lada.";
      return Response.json({ success: false, error: booking.error, message }, { status: 400 });
    }
    visitPhone = booking.phone;
  }
  const forOther = visitPhone !== String(customerPhone);
  // Who recommended: the person writing, with the name we already have for their number or, failing that, the
  // name of their WhatsApp profile (senderName, sent by the workflow).
  const sender = forOther ? await getKnownPatient(bot.tenantId, patientKeyOf(String(customerPhone))) : null;
  const referral = referralOf(forOther, String(customerPhone), sender?.name ?? cleanSenderName(senderName));

  // The service is loaded first: how it is delivered (in person, online or both) decides what the patient is asked.
  // The agent retypes the id by hand and can change its end (#140): the exact id first, then a tolerant search, and the
  // list of services when it cannot resolve (src/lib/service-ref-data.ts).
  const resolved = await findServiceForBot(bot, { productId, serviceName });
  if (!resolved.ok) return Response.json(serviceNotFoundBody(resolved.options), { status: 404 });
  const product = resolved.service;
  // A person handles it: nothing is booked and the chat is passed over (the team books it from the panel).
  if (needsStaff(product)) {
    return Response.json(await needsStaffBody(bot, { customerPhone: String(customerPhone) }, product), { status: 400 });
  }
  if (!isBookable(product, bot)) {
    // A service whose price is defined at another one (the injury that points to the general consultation) is not
    // booked itself: tell the agent which service to offer and book instead.
    const target = (await loadAssessmentTargets({ id: bot.tenantId, isBookingEnabled: bot.isBookingEnabled }, [product])).get(product.id);
    const message = target
      ? `El precio de este servicio se define en ${target.name}. Ofrece agendar ${target.name} (id ${target.id}) y no este servicio.`
      : "Este artículo no se agenda con cita.";
    return Response.json({ success: false, error: "not_bookable", message, ...(target ? { bookInstead: target } : {}) }, { status: 400 });
  }

  // Who is booking: a registered patient comes from their latest visit, a new one from what the agent collected.
  const patientKey = patientKeyOf(visitPhone);
  let patient: PatientData;
  if (isV2) {
    if (!patientKey) {
      return Response.json({ success: false, error: "Faltan datos: customerPhone" }, { status: 400 });
    }
    const known = await getKnownPatient(bot.tenantId, patientKey);
    // A known sender under another first name, with no other number: the agent dropped the other person's WhatsApp
    // (#72). Saving it would send that person's reminder to the sender and mix both patient records.
    if (!forOther && isOtherPersonsName(known, customerName)) {
      return Response.json(
        {
          success: false,
          error: "patient_phone_required",
          message:
            "Ese nombre no es el del paciente registrado de este número. Si la cita es para otra persona, pide su número de WhatsApp con lada y envíalo en patientPhone. Si es para quien escribe, agenda sin enviar customerName: se usa su nombre registrado.",
        },
        { status: 400 }
      );
    }
    const missing = missingIntake(known, { name: customerName });
    const merged = mergePatient(known, { name: customerName, email: customerEmail });
    if (!merged.name && !missing.includes("name")) missing.push("name");
    if (missing.length > 0) {
      return Response.json(
        {
          success: false,
          error: "patient_info_required",
          missing,
          message: "Es la primera cita de este paciente: pide el nombre completo antes de agendar. La edad o el año de nacimiento es opcional: no es necesario para agendar.",
        },
        { status: 400 }
      );
    }
    // A typed email must be valid; no email at all is fine.
    const typedEmail = typeof customerEmail === "string" ? customerEmail.trim() : "";
    if (typedEmail && !EMAIL_REGEX.test(typedEmail)) {
      return Response.json(
        { success: false, error: "invalid_email", message: "El correo no parece válido: pídelo de nuevo o confirma que no quiere dar uno." },
        { status: 400 }
      );
    }
    const resolved = resolveModality(bot.serviceModes, modality, product.visitModes);
    if (!resolved.ok) {
      const allowed = effectiveModes(bot.serviceModes, product.visitModes);
      const message =
        resolved.error === "modality_not_available"
          ? `Este servicio solo se atiende de forma ${allowed[0] === "ONLINE" ? "en línea" : "presencial"}. Díselo al paciente y no ofrezcas la otra opción.`
          : "Pregunta al paciente si la cita es presencial o en línea.";
      return Response.json({ success: false, error: resolved.error, message }, { status: 400 });
    }
    // The age is optional (#247): what is said wins, nothing said keeps the patient's record, a value that cannot be
    // read is refused once so the agent can ask again or book without it.
    const age = resolveVisitAge(known, { age: customerAge, birthYear: customerBirthYear }, now, bot.timeZone);
    if (!age.ok) return invalidAgeResponse();
    patient = {
      name: merged.name as string,
      email: merged.email,
      ageFacts: age.stored,
      safeAge: safeAgeOf(age.stored, now, bot.timeZone),
      modality: resolved.modality,
    };
  } else {
    if (!customerEmail || !EMAIL_REGEX.test(customerEmail)) {
      return Response.json(
        { success: false, error: "email_required", message: "Pide al cliente un correo electrónico válido para enviarle la invitación." },
        { status: 400 }
      );
    }
    const age = resolveVisitAge(null, { age: customerAge, birthYear: customerBirthYear }, now, bot.timeZone);
    if (!age.ok) return invalidAgeResponse();
    patient = {
      name: customerName,
      email: customerEmail.toLowerCase().trim(),
      ageFacts: age.stored,
      safeAge: safeAgeOf(age.stored, now, bot.timeZone),
      modality: null,
    };
  }

  // First name and surname on every visit (ticket #113). A registered patient whose stored name is one word is asked
  // once; sending the full name with the same first name passes the #72 check above.
  if (!isPlausibleFullName(patient.name)) {
    const typedName = typeof customerName === "string" && customerName.trim() !== "";
    return Response.json(
      {
        success: false,
        error: "full_name_required",
        message: typedName
          ? "Falta el nombre completo: pide nombre y apellido de quien va a la cita (no inventes ni uses un nombre de relleno) y vuelve a agendar enviándolo en customerName."
          : "El nombre registrado de este paciente no tiene apellido: pídele su apellido y vuelve a agendar enviando en customerName su nombre y apellido.",
      },
      { status: 400 }
    );
  }

  // Minors policy (#177), on the combined age. Before the pet, the slot and the visit limit: a minor who cannot book is
  // not told about anything else. Under NOT_SERVED the server hands the chat to a person and nothing is booked.
  const minors = decideMinors({ policy: bot.minorsPolicy, age: patient.safeAge, companionName });
  if (minors.kind !== "book") {
    const handedOff = minors.kind === "not_served" ? await handOffMinorsNotServed(bot, customerPhone) : false;
    const refusal = minorsRefusalBody(minors, handedOff);
    return Response.json(refusal.body, { status: refusal.status });
  }

  // Veterinary and pet-care businesses book per pet, so the history follows the animal.
  const pet = bot.usesPets ? cleanPetName(petName) : "";
  if (bot.usesPets && !pet) {
    return Response.json(
      { success: false, error: "pet_required", message: "Pide el nombre de la mascota antes de agendar." },
      { status: 400 }
    );
  }

  const duration = product.durationMinutes ?? DEFAULT_SERVICE_DURATION;
  const slot = buildSlot(date, time, duration, bot.businessHours, bot.timeZone);
  if (!slot) {
    return Response.json(
      { success: false, error: "Fecha u hora fuera del horario de atención" },
      { status: 400 }
    );
  }
  if (slot.start.getTime() <= Date.now()) {
    return Response.json({ success: false, error: "La fecha y hora ya pasaron" }, { status: 400 });
  }

  // Visit limit (ticket #141): a person has at most 3 active future visits in total; the next one is not booked and the
  // chat goes to a person. Counted by the patient of the visit and by the person writing. The server raises the hand-off so
  // it does not depend on the model calling a tool.
  if (patientKey) {
    const limit = await checkVisitLimit({
      tenantId: bot.tenantId,
      patientKey,
      writerKey: patientKeyOf(String(customerPhone)),
      now: new Date(),
    });
    if (!limit.allowed) {
      const handedOff = await handOffOverLimit(bot, customerPhone);
      return Response.json(visitLimitBody(handedOff, limit.max), { status: 409 });
    }
  }

  // Guest account per patient: by email when there is one, otherwise a stable placeholder per phone number.
  const accountEmail = patient.email ?? guestEmailFor(patientKey ?? visitPhone.replace(/\D/g, ""));
  let user = await prisma.user.findFirst({ where: { tenantId: bot.tenantId, email: accountEmail } });
  if (!user) {
    user = await prisma.user.create({
      data: { tenantId: bot.tenantId, email: accountEmail, name: patient.name, role: "CUSTOMER" },
    });
  }

  const reason = notes?.trim() || null;
  const calendarText = buildCalendarText({
    serviceName: product.name,
    customerName: patient.name,
    petName: pet || null,
    reason,
    fallbackReason: "Cita agendada por WhatsApp",
    phone: visitPhone,
    age: patient.ageFacts.customerBirthYear === null ? patient.safeAge : null,
    birthYear: patient.ageFacts.customerBirthYear,
    modality: patient.modality,
  });

  const result = await createAppointment({
    tenantId: bot.tenantId,
    userId: user.id,
    productId: product.id,
    appointmentDate: slot.start,
    durationMinutes: duration,
    status: "CONFIRMED",
    customerName: patient.name,
    customerPhone: visitPhone,
    customerEmail: patient.email,
    customerAge: patient.ageFacts.customerAge,
    customerBirthYear: patient.ageFacts.customerBirthYear,
    customerAgeStatedOn: patient.ageFacts.customerAgeStatedOn,
    // Kept only for a minor under WITH_COMPANION; null otherwise (decideMinors).
    companionName: minors.companionName,
    modality: patient.modality,
    referredByKey: referral.referredByKey,
    referredByName: referral.referredByName,
    bookingChannel: "WHATSAPP",
    // The sender wrote first and asked for this visit. Booking for someone else counts too: letting another person
    // book for you is accepting the reminder (owner, 10-dic). The reminder names who booked it (reminder-messages).
    whatsappConsentAt: new Date(),
    whatsappConsentSource: "WHATSAPP_BOOKING",
    notes: reason,
    petName: pet || null,
    petSpecies: bot.usesPets ? petSpecies ?? null : null,
    calendar: {
      summary: calendarText.summary,
      description: calendarText.description,
      // No email means no invitation: the event only lands on the doctor's calendar.
      attendeeEmail: patient.email ?? undefined,
      location: bot.addressText,
    },
  });
  if (!result.ok) {
    const body = await botSlotTakenBody({
      tenantId: bot.tenantId,
      zone: bot.timeZone,
      hours: bot.businessHours,
      durationMinutes: duration,
      productId: product.id,
      target: slot.start,
      now: new Date(),
    });
    return Response.json(body, { status: 409 });
  }
  const { appointment, meetLink } = result;

  return Response.json(
    {
      success: true,
      // Explicit: the visit exists. The agent says it is booked only after this.
      confirmed: true,
      appointmentId: appointment.id,
      // The service the app resolved and how: the name to say to the customer and the id to reuse.
      productId: product.id,
      serviceName: product.name,
      resolvedVia: resolved.via,
      date,
      time: formatSlotTime(slot.start, bot.timeZone),
      weekday: clinicWeekdayOf(slot.start, bot.timeZone),
      timeZone: bot.timeZone,
      timeZoneLabel: bot.timeZoneLabel,
      durationMinutes: duration,
      modality: patient.modality,
      // Who the visit is for, so the bot can name them and say the reminder goes to their number.
      patientName: patient.name,
      // The adult who comes with a minor, when the business asks for one; null otherwise.
      companionName: minors.companionName,
      // #247 rule 4: booked with no age under a minors policy: the business's rule, in its language, for the agent to say.
      ...(minors.ruleNotice
        ? { minorsRuleNotice: botRuleNotice(minors.ruleNotice, minorsRuleText(minors.ruleNotice, bot.messageLanguage)) }
        : {}),
      forOtherPerson: forOther,
      // The number the reminder goes to (last four digits), so a wrong recipient shows in the chat.
      recipientPhone: maskPhone(visitPhone),
      // The video link for an online visit; null when none could be created (the clinic sends it) or in person.
      meetLink: meetLink ? customerMeetUrl({ meetUrl: meetLink, meetShortCode: appointment.meetShortCode }, bot.shortLinkTenant) || null : null,
      // Office address and map link for an in person visit (or any visit in the legacy version).
      location: patient.modality === "ONLINE" ? null : bot.locationText || null,
    },
    { status: 201 }
  );
}
