// src/app/api/appointments/route.ts
import { NextRequest, NextResponse } from "next/server";
import { getVerticalProfile } from "@/lib/vertical-profile";
import { cleanPetName } from "@/lib/pets";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { resolveTenantSlug } from "@/lib/tenant";
import { apiError } from "@/lib/api-errors";

import { createAppointment } from "@/lib/appointments-service";
import { createFromPanel } from "@/lib/panel-appointments";
import { rateLimited } from "@/lib/rate-limit";
import { dateKeyInClinicZone, linkedEventKeys } from "@/lib/calendar-sync";
import { clinicDateKeyOf, clinicTimeOf } from "@/lib/clinic-time";
import { patientKeyOf } from "@/lib/patient-key";
import { checkWebVisitLimit } from "@/lib/booking-limit-data";
import { parseBusinessHours, slotWithinHours } from "@/lib/business-hours";
import { isBookable } from "@/lib/bookable";
import { needsStaff } from "@/lib/item-handoff";
import { dropLinkedExternal, fetchExternalAgenda } from "@/lib/external-calendar";
import { withNativeMismatches } from "@/lib/native-calendar-mismatch-sync";
import { calendarColorSettingsFor } from "@/lib/calendar-cancel-data";
import { calendarColorViewOf, colorContextOf, ownColorChoices } from "@/lib/visit-own-color";
import { BRAND_ONLY, agendaColorsOf, type AgendaColors } from "@/lib/agenda-state-color";
import { agendaCounts, matchesAgendaFilter } from "@/lib/agenda-calendar-rows";
import { omitReminderError } from "@/lib/reminder-state";
import { optedOutKeysOf, whatsappPermissionOf } from "@/lib/whatsapp-permission";
import { chatIdsForVisits } from "@/lib/visit-chat-link-data";
import { chatIdForPhone } from "@/lib/visit-chat-link";
import { can, omitClinicalNotes } from "@/lib/permissions";
import { buildCalendarText } from "@/lib/appointment-calendar-text";
import { guestEmailFor, resolveModality } from "@/lib/patient-intake";
import { ageDisplayOf, NO_AGE, safeAgeOf, safeAgeOfRow, storedAgeFrom, storedAgeOf } from "@/lib/age-account";
import { isPlausibleFullName } from "@/lib/full-name";
import { decideMinors, minorsPolicyOf, minorsWebError, omitCompanion, showsAgeUnknown } from "@/lib/minors-policy";
import { getTenantTimeZone, usableTimeZone } from "@/lib/tenant-time-zone";
import { DEFAULT_SERVICE_DURATION } from "@/lib/duration-units";
import { cancelNoticeOf, dragNoticesOf } from "@/lib/agenda-drag-notices";
import { noticeEnabled } from "@/lib/notice-switches";
import { MAX_RANGE_ITEMS, monthRange, parseAgendaRange, rangeBounds } from "@/lib/agenda-range";

const MONTH_RE = /^\d{4}-\d{2}$/;
// Panel bookings per user per minute (security review S5): plenty for a front desk, a stop for a runaway loop.
const PANEL_BOOKINGS_PER_MINUTE = 30;
const MINUTE_MS = 60_000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** The visits of the mismatched events (#225): those already read, plus one query for the rest. */
async function importVisitsFor<V extends { id: string }>(
  events: readonly { importVisitId?: string }[],
  known: readonly V[],
  readMissing: (ids: string[]) => Promise<V[]>,
): Promise<Map<string, V>> {
  const wanted = new Set(events.flatMap((e) => (e.importVisitId ? [e.importVisitId] : [])));
  if (wanted.size === 0) return new Map();
  const found = new Map(known.filter((v) => wanted.has(v.id)).map((v) => [v.id, v] as const));
  const missing = Array.from(wanted).filter((id) => !found.has(id));
  if (missing.length > 0) for (const v of await readMissing(missing)) found.set(v.id, v);
  return found;
}

/**
 * Admin agenda: one month of native and external (Google / Microsoft) appointments.
 * Status, search and day filters run on the server. Day markers always cover the whole month, so the calendar
 * keeps its dots. Counts (status tabs and KPI cards) cover the chosen day, or the whole month when no day is chosen;
 * they ignore the status and search filters.
 * Query: month=YYYY-MM, day=YYYY-MM-DD, status=ALL|PENDING|CONFIRMED|COMPLETED|CANCELLED|IN_CALENDAR|DELETED, q, page,
 * pageSize.
 * A calendar event that is not a visit (#210) lists only under ALL and IN_CALENDAR and counts only in ALL and
 * IN_CALENDAR; VISITS counts the visits alone (the TOTAL card).
 * DELETED (roles with "appointments.delete") lists the month's deleted visits with their delete / restore trail;
 * deleted visits never appear in the other tabs, the counts of those tabs or the calendar dots (ticket #103).
 *
 * Range read (ticket #225, the calendar view): from=YYYY-MM-DD&to=YYYY-MM-DD (business days, both included, at most
 * MAX_RANGE_DAYS) replaces month and day. It returns every matching row up to MAX_RANGE_ITEMS (`truncated` past it),
 * with no pages, and the counts and day markers cover the whole range: what the calendar shows is what it counts.
 * A from or to that is not a valid range answers 400; it never falls back to the month.
 */
async function getAdminAgenda(req: NextRequest, tenantId: string, role: string) {
  const sp = new URL(req.url).searchParams;
  const now = new Date();
  // Months and days are the business's own (Tenant.timeZone, ticket #111): a visit at 19:30 in Mexico City is on its
  // own day, never on the next UTC day.
  const zone = await getTenantTimeZone(tenantId);
  const dayOf = (iso: string) => clinicDateKeyOf(new Date(iso), zone);
  const defaultMonth = clinicDateKeyOf(now, zone).slice(0, 7);
  const monthParam = sp.get("month") ?? "";
  const month = MONTH_RE.test(monthParam) ? monthParam : defaultMonth;
  const range = parseAgendaRange(sp.get("from"), sp.get("to"));
  // A broken range must not answer another period without saying so.
  if (!range && (sp.has("from") || sp.has("to"))) return apiError("validation_failed", 400);
  const dayParam = sp.get("day") ?? "";
  // A range read covers its days whole: the day filter belongs to the month read only.
  const day = !range && DAY_RE.test(dayParam) ? dayParam : "";
  const status = sp.get("status") || "ALL";
  const q = (sp.get("q") || "").trim().toLowerCase();
  const page = Math.max(1, parseInt(sp.get("page") || "1") || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(sp.get("pageSize") || "20") || 20));

  const { start, end } = rangeBounds(range ?? monthRange(month), zone);

  const include = {
    product: {
      select: {
        id: true, name: true, price: true, priceMode: true, durationMinutes: true, images: true, category: true,
        // The shared space the service is served in (chairs, a room, a nursing area), shown as a label on the card.
        resources: { select: { resource: { select: { name: true } } } },
      },
    },
    user: { select: { id: true, name: true, email: true, image: true } },
    pet: { select: { name: true } },
  } as const;
  // "Eliminadas" (ticket #103): deleted visits of the month, with who deleted or restored them and when.
  const canSeeDeleted = can(role, "appointments.delete");
  const [nativeAppointments, deletedAppointments] = await Promise.all([
    prisma.appointment.findMany({
      where: { tenantId, deletedAt: null, appointmentDate: { gte: start, lte: end } },
      include,
      orderBy: { appointmentDate: "asc" },
    }),
    canSeeDeleted
      ? prisma.appointment.findMany({
          where: { tenantId, deletedAt: { not: null }, appointmentDate: { gte: start, lte: end } },
          include: {
            ...include,
            trail: { orderBy: { at: "asc" }, select: { action: true, at: true, user: { select: { name: true } } } },
          },
          orderBy: { appointmentDate: "asc" },
        })
      : Promise.resolve([]),
  ]);

  // Holes 4 and 5: the patients who asked not to receive WhatsApp messages, for the permission badge.
  const optedOutChats = await prisma.whatsAppChat.findMany({ where: { tenantId, optedOutAt: { not: null } }, select: { remoteJid: true } });
  const optedOutKeys = optedOutKeysOf(optedOutChats.map((c) => c.remoteJid));
  // #245 D10: the chat each visit's phone opens in the app's WhatsApp panel. One read per load; only for a person who
  // may see chats, so the id never reaches anyone else.
  const chatIds = await chatIdsForVisits(
    tenantId,
    can(role, "whatsapp.chats"),
    [...nativeAppointments, ...deletedAppointments].map((a) => a.customerPhone)
  );
  // The label "edad sin registrar" (#177): only in a business with a minors policy.
  const policyRow = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { minorsPolicy: true, businessHours: true, timeZone: true, movedNoticeEnabled: true, cancelledNoticeEnabled: true } });
  const minorsPolicy = minorsPolicyOf(policyRow?.minorsPolicy);
  // The age of each visit is counted with the business's today (#247).
  const agendaZone = usableTimeZone(policyRow?.timeZone);
  const agendaNow = new Date();

  // Clinical notes only reach roles with "appointments.notes" (STAFF sees the agenda without them).
  const movedNoticeOn = noticeEnabled(policyRow, "moved");
  const cancelledNoticeOn = noticeEnabled(policyRow, "cancelled");
  const format = (a: (typeof nativeAppointments)[number]) => ({
    ...omitClinicalNotes(role, omitReminderError(a)),
    source: "native" as const,
    whatsappPermission: whatsappPermissionOf(a, patientKeyOf(a.customerPhone), optedOutKeys),
    // What the calendar's question before a drag or a stretch may promise (#225), from the stored email.
    dragNotices: dragNoticesOf(a, whatsappPermissionOf(a, patientKeyOf(a.customerPhone), optedOutKeys), movedNoticeOn),
    // Whether "¿Cancelar la cita?" may say the patient will be told (#225): the rule of notifyCancelledFromPanel.
    cancelNotice: cancelNoticeOf(a, whatsappPermissionOf(a, patientKeyOf(a.customerPhone), optedOutKeys), cancelledNoticeOn),
    ageUnknown: showsAgeUnknown(minorsPolicy, safeAgeOfRow(a, agendaNow, agendaZone)),
    // The visit's age counted today (#247): the edit form reads it while the age field is untouched.
    safeAge: safeAgeOfRow(a, agendaNow, agendaZone),
    // How the age is shown on the card (#247): a year with the ages it can mean, or the age with the day it was said.
    ageDisplay: ageDisplayOf(storedAgeOf(a), agendaNow, agendaZone),
    customerName: a.customerName || a.user?.name || "Paciente",
    customerPhone: a.customerPhone || null,
    waChatId: chatIdForPhone(a.customerPhone, chatIds),
    customerEmail: a.customerEmail || a.user?.email || null,
    appointmentDate: a.appointmentDate.toISOString(),
    createdAt: a.createdAt.toISOString(),
  });
  let formattedNative: any[] = nativeAppointments.map(format);
  const formattedDeleted = deletedAppointments.map(({ trail, ...a }) => ({
    ...format(a),
    deletedAt: a.deletedAt?.toISOString() ?? null,
    trail: trail.map((t) => ({ action: t.action, at: t.at.toISOString(), by: t.user?.name ?? null })),
  }));

  // Calendar events that mirror a native booking are already listed as native rows; skip them here.
  let externalAppointments: any[] = [];
  try {
    const { items: fetched, eventMarks, eventFacts } = await fetchExternalAgenda(tenantId, start.toISOString(), end.toISOString());
    // Each visit's own color, from its Google event (plan color-de-cita). Google not read: no color, no error.
    if (eventMarks) formattedNative = await withCalendarColors(tenantId, formattedNative, eventMarks);
    // A visit whose event was moved, shortened or removed in Google gets a warning (#245). It only warns: nothing moves.
    formattedNative = await withNativeMismatches(tenantId, formattedNative, eventFacts);
    // External events reuse internalNotes for the event location; same rule as native rows.
    externalAppointments = dropLinkedExternal(fetched, linkedEventKeys(nativeAppointments)).map((e) =>
      omitClinicalNotes(role, e),
    );
  } catch (extErr) {
    console.warn("[GET /api/appointments] Error fetching external calendar:", extErr);
  }

  // A mismatched event carries its visit (#225), for its two fixes: the visit may be outside this period. Nested in the
  // event row, it never counts twice (counts read the top-level rows only).
  try {
    const visits = await importVisitsFor(externalAppointments, formattedNative, (ids) =>
      prisma.appointment.findMany({ where: { tenantId, deletedAt: null, id: { in: ids } }, include }).then((rows) => rows.map(format)),
    );
    externalAppointments = externalAppointments.map((e) =>
      e.importVisitId && visits.has(e.importVisitId) ? { ...e, importVisit: visits.get(e.importVisitId) } : e,
    );
  } catch (visitErr) {
    console.warn("[GET /api/appointments] Could not read the visits of mismatched events:", visitErr);
  }

  const all: any[] = [...formattedNative, ...externalAppointments].sort(
    (a, b) => new Date(a.appointmentDate).getTime() - new Date(b.appointmentDate).getTime()
  );

  // Counts follow the day filter (the whole month when no day is chosen), but not status or search,
  // so every status tab shows how many visits it would list for that day.
  const inScope = day ? all.filter((a) => dayOf(String(a.appointmentDate)) === day) : all;
  // Visit counters count visits only; calendar events count in ALL and IN_CALENDAR (#210).
  const counts: Record<string, number> = { ...agendaCounts(inScope) };
  // Deleted visits have their own tab: they never count in "Todas", the KPIs or the calendar dots.
  if (canSeeDeleted) {
    counts.DELETED = formattedDeleted.filter((a) => !day || dayOf(a.appointmentDate) === day).length;
  }

  const days = Array.from(new Set(all.map((a) => dayOf(String(a.appointmentDate)))));
  // The colors every member of the team sees in the agenda (plan colores-cita-espejo, part C).
  const agendaColors = await agendaColorsFor(tenantId);

  const showDeleted = status === "DELETED" && canSeeDeleted;
  const matchesStatus = (a: { source?: string; status: string; customerConfirmedAt?: Date | null }) => showDeleted || matchesAgendaFilter(a, status);

  const matchesSearch = (a: any) =>
    !q ||
    [a.customerName, a.user?.name, a.customerPhone, a.product?.name, a.notes].some((v) =>
      String(v ?? "").toLowerCase().includes(q)
    );

  const source: any[] = showDeleted ? formattedDeleted : all;
  const filtered = source.filter(
    (a) =>
      (!day || dayOf(String(a.appointmentDate)) === day) &&
      matchesStatus(a) &&
      matchesSearch(a)
  );

  if (range) {
    return NextResponse.json({
      items: filtered.slice(0, MAX_RANGE_ITEMS),
      total: filtered.length,
      truncated: filtered.length > MAX_RANGE_ITEMS,
      range,
      // The calendar greys the hours the business is closed (#225).
      hours: parseBusinessHours(policyRow?.businessHours),
      counts,
      days,
      timeZone: zone,
      agendaColors,
    });
  }

  return NextResponse.json({
    items: filtered.slice((page - 1) * pageSize, page * pageSize),
    total: filtered.length,
    page,
    pageSize,
    counts,
    days,
    timeZone: zone,
    agendaColors,
  });
}

/**
 * The business's agenda colors (plan colores-cita-espejo, part C, #255): whether Google is connected and the three
 * colors of the states, read from this business's Google connection only. The settings route is for ADMIN; the agenda
 * is for the whole team, so this read-only copy carries the colors and nothing else of the connection (no token, mail
 * or id). Unreadable: the brand's tones.
 */
async function agendaColorsFor(tenantId: string): Promise<AgendaColors> {
  try {
    const [connection, tenant] = await Promise.all([
      prisma.connectedApp.findUnique({
        where: { tenantId_provider: { tenantId, provider: "GOOGLE" } },
        select: { metadata: true },
      }),
      prisma.tenant.findUnique({ where: { id: tenantId }, select: { theme: { select: { primaryColor: true } } } }),
    ]);
    return agendaColorsOf(connection !== null, connection?.metadata ?? null, tenant?.theme?.primaryColor ?? null);
  } catch (err) {
    console.warn("[GET /api/appointments] Could not read the agenda colors:", err instanceof Error ? err.message : "error");
    return BRAND_ONLY;
  }
}

/**
 * Adds `calendarColor` to each visit linked to an event on the primary Google calendar (plan color-de-cita): its own
 * color, if any, and the colors the panel offers. A failure leaves the rows as they were.
 */
async function withCalendarColors(
  tenantId: string,
  rows: any[],
  eventMarks: ReadonlyMap<string, import("@/lib/visit-own-color").ColorMarks>,
): Promise<any[]> {
  try {
    const [{ colors, handColors }, tenant] = await Promise.all([
      calendarColorSettingsFor(tenantId),
      prisma.tenant.findUnique({ where: { id: tenantId }, select: { theme: { select: { primaryColor: true } } } }),
    ]);
    const ctx = colorContextOf(colors, handColors);
    const choices = ownColorChoices(colors, tenant?.theme?.primaryColor ?? null);
    return rows.map((row) => {
      const marks = row.externalProvider === "GOOGLE" && row.externalEventId ? eventMarks.get(row.externalEventId) : undefined;
      return marks ? { ...row, calendarColor: calendarColorViewOf(marks, ctx, choices) } : row;
    });
  } catch (err) {
    console.warn("[GET /api/appointments] Could not read the calendar colors:", err instanceof Error ? err.message : "error");
    return rows;
  }
}

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    let tenantId: string | null = (session?.user as any)?.tenantId ?? null;
    let userId: string | null = session?.user?.id ?? null;
    const role: string = session?.user?.role ?? "";
    // ADMIN and STAFF get the business agenda; anyone else only their own appointments.
    const isAdmin = can(role, "appointments.view");

    if (!tenantId) {
      const host = req.headers.get("host") || "";
      const tenantSlug = resolveTenantSlug(host);
      const tenant = await prisma.tenant.findFirst({
        where: { OR: [{ slug: tenantSlug }, { customDomain: tenantSlug }] },
        select: { id: true },
      });
      if (!tenant) return apiError("tenant_not_found", 404);
      tenantId = tenant.id;
    }

    // Admin agenda is paginated by month (see getAdminAgenda).
    if (isAdmin) return getAdminAgenda(req, tenantId, role);

    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status");
    const dateStr = searchParams.get("date"); // YYYY-MM-DD
    const limit = parseInt(searchParams.get("limit") || "100");

    const where: any = { tenantId };

    // Si no es admin, solo puede ver sus propias citas
    if (!isAdmin) {
      if (!userId) {
        return apiError("unauthorized", 401);
      }
      where.userId = userId;
    }

    if (status && status !== "ALL") {
      where.status = status;
    }

    if (dateStr) {
      const startOfDay = new Date(`${dateStr}T00:00:00.000Z`);
      const endOfDay = new Date(`${dateStr}T23:59:59.999Z`);
      where.appointmentDate = {
        gte: new Date(startOfDay.getTime() - 86400000), // margen de zona horaria
        lte: new Date(endOfDay.getTime() + 86400000),
      };
    }

    const nativeAppointments = await prisma.appointment.findMany({
      where: { ...where, deletedAt: null },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            price: true, priceMode: true,
            durationMinutes: true,
            images: true,
            category: true,
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            image: true,
          },
        },
      },
      orderBy: { appointmentDate: "asc" },
      take: limit,
    });

    // A customer never receives the clinical notes written about their own visit.
    const formattedNative = nativeAppointments.map((a) => ({
      ...omitClinicalNotes(role, omitReminderError(a)),
      source: "native" as const,
      customerName: a.customerName || a.user?.name || "Paciente",
      customerPhone: a.customerPhone || null,
      appointmentDate: a.appointmentDate.toISOString(),
      createdAt: a.createdAt.toISOString(),
    }));

    return NextResponse.json(formattedNative);
  } catch (error: any) {
    console.error("[GET /api/appointments] Error:", error);
    return apiError("internal_error", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    let tenantId: string | null = (session?.user as any)?.tenantId ?? null;
    // An ADMIN or STAFF session books from /admin/citas for the patient typed in the form: its own rules live in
    // src/lib/panel-appointments.ts (ticket #103). Everything below is the public booking (web storefront).
    const isPanelSession = can(session?.user?.role, "appointments.book");
    // A logged-in customer owns the booking; a guest gets an account from the email or the phone.
    let userId: string | null = isPanelSession ? null : session?.user?.id ?? null;

    const host = req.headers.get("host") || "";
    const tenantSlug = resolveTenantSlug(host);
    const tenant = await prisma.tenant.findFirst({
      where: tenantId
        ? { id: tenantId } 
        : { OR: [{ slug: tenantSlug }, { customDomain: tenantSlug }] },
      select: {
        id: true,
        name: true,
        whatsappNumber: true,
        vertical: true,
        isBookingEnabled: true,
        businessHours: true,
        timeZone: true,
        serviceModes: true,
        minorsPolicy: true,
        hasPhysicalLocation: true,
        address: true,
      },
    });

    if (!tenant) return apiError("tenant_not_found", 404);
    tenantId = tenant.id;

    const body = await req.json();
    if (isPanelSession) {
      // Each refused time reads the calendar for the nearest free ones; a runaway loop must not burn that quota.
      if (rateLimited(`panel-book:${tenant.id}:${session?.user?.id}`, PANEL_BOOKINGS_PER_MINUTE, MINUTE_MS)) {
        return apiError("too_many_attempts", 429);
      }
      return createFromPanel({ role: session?.user?.role ?? "", tenant, body, now: new Date() });
    }
    const { productId, appointmentDate, notes, clientName, clientEmail, clientPhone, clientAge, modality: requestedModality, petName, petSpecies, whatsappConsent, companionName } = body;

    if (!productId || !appointmentDate) {
      return apiError("service_and_date_required", 400);
    }
    // The phone is the patient's identity (visit history), so every booking needs a usable one.
    if (!patientKeyOf(clientPhone)) {
      return apiError("phone_required", 400);
    }
    // First name and surname on every visit (ticket #113).
    if (!isPlausibleFullName(clientName)) {
      return apiError("full_name_required", 400);
    }
    // The age or year of birth is optional (#247). This door has no session, so it decides and saves ONLY what this
    // request wrote: it never reads the patient's record (a stranger could learn a phone's age or that it belongs to
    // a minor). Nothing typed saves no data; the patient's record survives because the newest visit with data wins
    // when the bot or the panel read it. Something typed that cannot be read is refused.
    const now = new Date();
    const bookingZone = usableTimeZone(tenant.timeZone);
    const said = storedAgeFrom({ age: clientAge }, now, bookingZone);
    if (said.kind === "invalid") return apiError("age_invalid", 400);
    const ageFacts = said.kind === "set" ? said.stored : NO_AGE;
    const age = safeAgeOf(ageFacts, now, bookingZone);
    // Minors policy (#177): a minor needs an adult companion with first name and surname, or is not booked at all.
    // The form shows the same rule; the server decides. Nothing is created when it refuses. Without any age the visit
    // is booked and the general rule is told in the answer (#247).
    const minors = decideMinors({ policy: minorsPolicyOf(tenant.minorsPolicy), age, companionName });
    if (minors.kind !== "book") {
      const code = minorsWebError(minors);
      if (!code) return apiError("internal_error", 500);
      return apiError(code, code === "minors_not_served" ? 409 : 400);
    }
    // Veterinary and pet-care businesses book per pet, so the history follows the animal.
    const { usesPets } = getVerticalProfile(tenant.vertical, tenant.isBookingEnabled);
    const pet = usesPets ? cleanPetName(petName) : "";
    if (usesPets && !pet) {
      return apiError("pet_required", 400);
    }

    // Verificar que el producto exista y pertenezca al tenant
    const product = await prisma.product.findFirst({
      where: { id: productId, tenantId, deletedAt: null },
    });

    if (!product) {
      return apiError("product_not_found", 404);
    }

    // In person or online: the service decides (its own setting, or the business default). When both are possible
    // the patient must choose. A mode the service does not offer is refused.
    const resolvedModality = resolveModality(tenant.serviceModes, requestedModality, product.visitModes);
    if (!resolvedModality.ok) {
      return apiError(resolvedModality.error, 400);
    }
    const modality = resolvedModality.modality;

    // An item a person handles is booked by the team from the panel, not on the website.
    if (needsStaff(product)) return apiError("needs_staff", 400);

    // The item must be sold by appointment and the time must be inside business hours.
    if (!isBookable(product, tenant)) {
      return apiError("not_bookable", 400);
    }

    // Visit limit (ticket #141): at most 3 active future visits per person, counted by the phone of the visit and, with a
    // customer session, by their account. Before any account or visit is created. No chat on the web: nothing is paused.
    const limit = await checkWebVisitLimit({
      tenantId,
      patientKey: patientKeyOf(clientPhone) as string,
      userId,
      now: new Date(),
    });
    if (!limit.allowed) return apiError("visit_limit_reached", 409);

    // Resolver usuario: si está logueado usar su cuenta, sino crear o buscar usuario cliente
    if (!userId) {
      // No email: a stable placeholder per phone number, so repeat visits reuse one guest account.
      const email = clientEmail?.toLowerCase()?.trim() || guestEmailFor(patientKeyOf(clientPhone) as string);
      let user = await prisma.user.findFirst({
        where: { tenantId, email },
      });

      if (!user) {
        user = await prisma.user.create({
          data: {
            tenantId,
            email,
            name: clientName || "Paciente / Cliente",
            role: "CUSTOMER",
          },
        });
      } else if (clientName && (!user.name || user.name === "Paciente / Cliente")) {
        await prisma.user.update({
          where: { id: user.id },
          data: { name: clientName },
        });
      }
      userId = user.id;
    }

    const apptDate = new Date(appointmentDate);
    if (isNaN(apptDate.getTime())) {
      return apiError("date_invalid", 400);
    }

    if (apptDate.getTime() <= Date.now()) {
      return apiError("date_in_past", 400);
    }

    const duration = product.durationMinutes || DEFAULT_SERVICE_DURATION;

    const hours = parseBusinessHours(tenant.businessHours);
    const zone = usableTimeZone(tenant.timeZone);
    const day = dateKeyInClinicZone(apptDate, zone);
    if (!slotWithinHours(hours, day, clinicTimeOf(apptDate, zone), duration)) {
      return apiError("outside_business_hours", 400);
    }

    // Notes hold only the patient's reason. Name and phone live in their own columns.
    const reason = notes?.trim() || null;
    const calendarText = buildCalendarText({
      serviceName: product.name,
      customerName: clientName || null,
      petName: pet || null,
      reason,
      fallbackReason: "Cita agendada vía web",
      phone: clientPhone || null,
      age: ageFacts.customerBirthYear === null ? age : null,
      birthYear: ageFacts.customerBirthYear,
      modality,
    });

    const result = await createAppointment({
      tenantId,
      userId,
      productId,
      appointmentDate: apptDate,
      durationMinutes: duration,
      status: "PENDING",
      customerName: clientName || null,
      customerPhone: clientPhone || null,
      customerEmail: clientEmail?.toLowerCase().trim() || null,
      ...ageFacts,
      // Kept only for a minor under WITH_COMPANION; null otherwise (decideMinors).
      companionName: minors.companionName,
      modality,
      bookingChannel: "WEB",
      // The customer ticked the WhatsApp reminders box on /agendar. Unticked = no consent (never assumed).
      whatsappConsentAt: whatsappConsent === true ? new Date() : null,
      whatsappConsentSource: whatsappConsent === true ? "WEB_CHECKBOX" : null,
      notes: reason,
      petName: pet || null,
      petSpecies: usesPets ? petSpecies ?? null : null,
      calendar: {
        summary: calendarText.summary,
        description: calendarText.description,
        // No email means no invitation: the event only lands on the doctor's calendar.
        attendeeEmail: clientEmail || "",
        location: tenant.hasPhysicalLocation ? tenant.address : null,
      },
    });
    if (!result.ok) return apiError("slot_unavailable", 409);

    // Without the companion's name (#177): the rest of the row is unchanged here (#67 is a separate ticket).
    // ruleNotice (#247): booked with no age under a minors rule; the page says the business's general rule.
    return NextResponse.json({ ...omitCompanion(result.appointment), ruleNotice: minors.ruleNotice ?? null }, { status: 201 });
  } catch (error: any) {
    console.error("[POST /api/appointments] Error:", error);
    return apiError("internal_error", 500);
  }
}
