// src/lib/ai/execute-tool.ts
import { appointmentSummary, confirmationState, shownStatusOf } from "@/lib/confirmation-state";
import { priceFieldsFor } from "@/lib/price-text";
import { prisma } from "@/lib/db";
import { newCustomersWhere } from "@/lib/calendar-import-rule";
import { getAppToken, getConnectedProvider } from "@/lib/connected-apps";
import { addClinicDays, clinicDateKeyOf, clinicDateTime, clinicTimeOf, isRealClinicTime } from "@/lib/clinic-time";
import { getTenantTimeZone, usableTimeZone } from "@/lib/tenant-time-zone";
import { daySlots, formatBusinessHours, parseBusinessHours } from "@/lib/business-hours";
import { getBusyPeriods } from "@/lib/calendar-sync";
import { slotChecker } from "@/lib/slot-check";
import { DEFAULT_SERVICE_DURATION } from "@/lib/duration-units";
import { agendaRange, attendedFigures, busiestSlots, cancellationsByWeekday, pastRange, summaryRange, type DateKeyRange } from "@/lib/ai/agenda-stats";
import { productSales, revenueByDay, serviceTally, statusTally } from "@/lib/ai/figures";
import { LOW_STOCK_THRESHOLD } from "@/lib/assistant/today";

type Period = "day" | "week" | "month" | "year" | "all";

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** Start of a business day (inclusive) and start of the next one (exclusive), as instants, in its own zone. */
function clinicDayRange(dateKey: string, zone: string) {
  return {
    gte: new Date(clinicDateTime(dateKey, "00:00", zone)),
    lt: new Date(clinicDateTime(addClinicDays(dateKey, 1), "00:00", zone)),
  };
}

/** The instants that cover a range of business days: from the first one's start to the start after the last one. */
function clinicRange({ fromKey, toKey }: DateKeyRange, zone: string) {
  return { gte: clinicDayRange(fromKey, zone).gte, lt: clinicDayRange(toKey, zone).lt };
}

type SalesPeriod = "day" | "week" | "month" | "year";

/** A sales period on the business's calendar ("month" is the current one), never on the server's clock. */
async function periodDates(tenantId: string, period: SalesPeriod) {
  const zone = await getTenantTimeZone(tenantId);
  const days = summaryRange(period, clinicDateKeyOf(new Date(), zone));
  return { zone, from: days.fromKey, to: days.toKey, startDate: clinicDayRange(days.fromKey, zone).gte, endDate: new Date() };
}

/** The business's own past days (today included) for an agenda summary. */
async function pastAgendaDays(tenantId: string, period: string, rangeOf = pastRange) {
  const zone = await getTenantTimeZone(tenantId);
  const days = rangeOf(period, clinicDateKeyOf(new Date(), zone));
  return { zone, days, between: clinicRange(days, zone) };
}

export async function executeTool(
  toolName: string,
  input: Record<string, any>,
  tenantId: string // siempre viene de la sesion — nunca del usuario
): Promise<string> {
  try {
    switch (toolName) {

      // ── VENTAS ──────────────────────────────────────────
      case "get_sales_summary": {
        const { startDate, endDate, from, to } = await periodDates(tenantId, input.period);
        const orders = await prisma.order.findMany({
          where: { tenantId, status: "PAID", createdAt: { gte: startDate, lte: endDate } },
        });
        const total = orders.reduce((s, o) => s + o.total, 0);
        // Periodo anterior para comparacion
        const prevStart = new Date(startDate);
        const prevEnd = new Date(startDate);
        const diff = endDate.getTime() - startDate.getTime();
        prevStart.setTime(startDate.getTime() - diff);
        const prevOrders = await prisma.order.findMany({
          where: { tenantId, status: "PAID", createdAt: { gte: prevStart, lte: prevEnd } },
        });
        const prevTotal = prevOrders.reduce((s, o) => s + o.total, 0);
        const change = prevTotal > 0 ? ((total - prevTotal) / prevTotal) * 100 : 0;
        return JSON.stringify({
          totalRevenue: total,
          orderCount: orders.length,
          averageTicket: orders.length > 0 ? total / orders.length : 0,
          vsLastPeriod: { amount: prevTotal, changePercent: Math.round(change) },
          period: input.period,
          from,
          to,
        });
      }

      case "get_top_products": {
        const { startDate, endDate } = input.period !== "all" ? await periodDates(tenantId, input.period) : { startDate: new Date(0), endDate: new Date() };
        const items = await prisma.orderItem.findMany({
          where: { order: { tenantId, status: "PAID", createdAt: { gte: startDate, lte: endDate } } },
          select: { productId: true, quantity: true, unitPrice: true, product: { select: { name: true } } },
        });
        return JSON.stringify(productSales(items.map((item) => ({ ...item, name: item.product.name })), input.limit ?? 5));
      }

      case "get_orders_by_status": {
        // "all" is every order in that state, whatever its date: what the screen of today counts.
        const dates = input.period && input.period !== "all" ? await periodDates(tenantId, input.period) : null;
        const where = { tenantId, status: input.status, ...(dates ? { createdAt: { gte: dates.startDate, lte: dates.endDate } } : {}) };
        const total = await prisma.order.count({ where });
        const orders = await prisma.order.findMany({
          where,
          include: { user: { select: { name: true, email: true } } },
          take: 20,
          orderBy: { createdAt: "desc" },
        });
        return JSON.stringify({ count: total, listed: orders.length, orders: orders.map(o => ({ id: o.id.slice(0, 8), total: o.total, customer: o.user.name ?? o.user.email, date: o.createdAt })) });
      }

      case "get_revenue_trend": {
        const { startDate, endDate, zone } = await periodDates(tenantId, input.period);
        const orders = await prisma.order.findMany({
          where: { tenantId, status: "PAID", createdAt: { gte: startDate, lte: endDate } },
          select: { total: true, createdAt: true },
          orderBy: { createdAt: "asc" },
        });
        return JSON.stringify(revenueByDay(orders, zone));
      }

      // ── CLIENTES ────────────────────────────────────────
      case "get_customer_stats": {
        const { startDate, endDate } = await periodDates(tenantId, input.period);
        const totalCustomers = await prisma.user.count({ where: { tenantId, role: "CUSTOMER" } });
        // Imported patients (#189) were already the business's: they are not new customers.
        const newCustomers = await prisma.user.count({ where: newCustomersWhere(tenantId, { gte: startDate, lte: endDate }) });
        const returningCustomers = await prisma.order.groupBy({
          by: ["userId"],
          where: { tenantId, status: "PAID", createdAt: { gte: startDate, lte: endDate } },
          having: { userId: { _count: { gt: 1 } } },
        });
        return JSON.stringify({ totalCustomers, newInPeriod: newCustomers, returningInPeriod: returningCustomers.length, period: input.period });
      }

      case "get_top_customers": {
        const { startDate, endDate } = input.period === "all" ? { startDate: new Date(0), endDate: new Date() } : await periodDates(tenantId, input.period as SalesPeriod);
        const limit = input.limit ?? 5;
        const grouped = await prisma.order.groupBy({
          by: ["userId"],
          where: { tenantId, status: "PAID", createdAt: { gte: startDate, lte: endDate } },
          _sum: { total: true },
          _count: { id: true },
          orderBy: { _sum: { total: "desc" } },
          take: limit,
        });
        const enriched = await Promise.all(
          grouped.map(async (g) => {
            const u = await prisma.user.findUnique({ where: { id: g.userId }, select: { name: true, email: true } });
            return { customer: u?.name ?? u?.email ?? "Desconocido", totalSpent: g._sum.total ?? 0, orderCount: g._count.id };
          })
        );
        return JSON.stringify(enriched);
      }

      // ── PREGUNTAS FRECUENTES ────────────────────────────
      case "get_faqs": {
        const faqs = await prisma.fAQ.findMany({
          where: { tenantId, isActive: true },
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
          take: input.limit ?? 30,
          select: { question: true, answer: true },
        });
        return JSON.stringify({ count: faqs.length, faqs });
      }

      // ── PRODUCTOS Y REVIEWS ─────────────────────────────
      case "get_product_reviews": {
        const limit = input.limit ?? 10;
        const where: any = { tenantId };
        if (input.productSlug) {
          const p = await prisma.product.findUnique({ where: { tenantId_slug: { tenantId, slug: input.productSlug } } });
          if (p) where.productId = p.id;
        }
        if (input.minRating) where.rating = { ...where.rating, gte: input.minRating };
        if (input.maxRating) where.rating = { ...where.rating, lte: input.maxRating };
        const reviews = await prisma.review.findMany({
          where,
          include: { user: { select: { name: true } }, product: { select: { name: true } } },
          orderBy: { createdAt: "desc" },
          take: limit,
        });
        return JSON.stringify(reviews.map(r => ({ product: r.product.name, customer: r.user.name ?? "Anónimo", rating: r.rating, comment: r.comment, date: r.createdAt })));
      }

      case "get_products_performance": {
        const { startDate, endDate } = await periodDates(tenantId, input.period);
        const products = await prisma.product.findMany({
          where: { tenantId, deletedAt: null },
          include: {
            orderItems: { where: { order: { status: "PAID", createdAt: { gte: startDate, lte: endDate } } } },
            reviews: { where: { tenantId } },
          },
        });
        return JSON.stringify(products.map(p => ({
          name: p.name,
          stock: p.stock,
          isActive: p.isActive,
          unitsSold: p.orderItems.reduce((s, i) => s + i.quantity, 0),
          revenue: p.orderItems.reduce((s, i) => s + i.unitPrice * i.quantity, 0),
          avgRating: p.reviews.length > 0 ? (p.reviews.reduce((s, r) => s + r.rating, 0) / p.reviews.length).toFixed(1) : null,
          reviewCount: p.reviews.length,
        })));
      }

      case "get_low_stock_products": {
        const threshold = input.threshold ?? LOW_STOCK_THRESHOLD;
        const products = await prisma.product.findMany({
          // Services have no stock: only physical products can run out.
          where: { tenantId, itemType: "PHYSICAL", stock: { lte: threshold }, isActive: true, deletedAt: null },
          orderBy: { stock: "asc" },
        });
        return JSON.stringify(products.map(p => ({ name: p.name, stock: p.stock, price: p.price })));
      }

      // ── CITAS Y CONSULTAS MÉDICAS / SERVICIOS ──────────
      case "get_appointments": {
        // Days are the business's own days (Tenant.timeZone), never the server's clock.
        const zone = await getTenantTimeZone(tenantId);
        const todayKey = clinicDateKeyOf(new Date(), zone);
        const days: DateKeyRange | null =
          input.date && DATE_KEY.test(input.date) ? { fromKey: input.date, toKey: input.date } : agendaRange(input.period, todayKey);
        // Without a status, cancelled visits are left out: they are not on the agenda.
        const status =
          input.status === "ALL" ? undefined : input.status ? input.status : { notIn: ["CANCELLED" as const] };
        const where = {
          tenantId,
          ...(status ? { status } : {}),
          ...(days ? { appointmentDate: clinicRange(days, zone) } : {}),
        };

        const total = await prisma.appointment.count({ where: { ...where, deletedAt: null } });
        const appointments = await prisma.appointment.findMany({
          // Newy AI never sees deleted visits (ticket #103, D13).
          where: { ...where, deletedAt: null },
          include: {
            product: { select: { name: true, durationMinutes: true, price: true, priceMode: true } },
            // Only the name is read. Emails, visit notes and clinical notes never reach the model.
            user: { select: { name: true } },
            pet: { select: { name: true } },
          },
          orderBy: { appointmentDate: "asc" },
          take: Math.min(Number(input.limit) || 20, 50),
        });

        // Every status of the period, whatever the list filters or cuts: what the model must count with.
        const everyVisit = (
          await prisma.appointment.findMany({
            where: { tenantId, deletedAt: null, ...(days ? { appointmentDate: clinicRange(days, zone) } : {}) },
            select: { status: true, product: { select: { name: true, price: true, priceMode: true } } },
          })
        ).map((v) => ({
          status: v.status,
          service: v.product?.name ?? "Consulta General",
          price: v.product && (!v.product.priceMode || v.product.priceMode === "FIXED") ? v.product.price : null,
        }));

        return JSON.stringify({
          count: total,
          byStatus: statusTally(everyVisit),
          byService: serviceTally(everyVisit),
          listed: appointments.length,
          period: input.period ?? (input.date ? `date:${input.date}` : "all"),
          ...(days ? { from: days.fromKey, to: days.toKey } : {}),
          appointments: appointments.map((a) => ({
            id: a.id.slice(0, 8),
            patientName: a.customerName || a.user?.name || "Sin nombre",
            ...(a.pet ? { petName: a.pet.name } : {}),
            service: a.product?.name ?? "Consulta General",
            durationMinutes: a.durationMinutes ?? a.product?.durationMinutes ?? DEFAULT_SERVICE_DURATION,
            ...(a.product ? priceFieldsFor(a.product, "es") : { price: null }),
            date: clinicDateKeyOf(a.appointmentDate, zone),
            time: clinicTimeOf(a.appointmentDate, zone),
            status: shownStatusOf(a),
          })),
        });
      }

      case "get_appointments_summary": {
        const { days, between } = await pastAgendaDays(tenantId, input.period, summaryRange);
        const startDate = between.gte;
        const endDate = between.lt;

        // Primero consultamos las citas nativas del CRM
        const nativeAppointments = await prisma.appointment.findMany({
          where: { tenantId, deletedAt: null, appointmentDate: between },
          include: { product: { select: { name: true, price: true } } },
        });

        if (nativeAppointments.length > 0) {
          return JSON.stringify({
            source: "crm_native",
            ...appointmentSummary(nativeAppointments),
            ...attendedFigures(nativeAppointments, new Date()),
            period: input.period,
            from: days.fromKey,
            to: days.toKey,
          });
        }

        // Si no hay nativas, revisar si hay calendario externo conectado
        const calProvider = await getConnectedProvider(tenantId, ["GOOGLE", "MICROSOFT"]);
        if (!calProvider) {
          return JSON.stringify({
            total: 0,
            confirmed: 0,
            completed: 0,
            pending: 0,
            cancelled: 0,
            attendanceRate: 0,
            message: "No se encontraron citas registradas en la agenda para este periodo.",
            period: input.period,
          });
        }
        const calToken = await getAppToken(tenantId, calProvider);
        if (!calToken) {
          return JSON.stringify({ error: "Token de calendario expirado. Reconectar desde Apps." });
        }

        const timeMin = startDate.toISOString();
        const timeMax = endDate.toISOString();

        let calEvents: any[] = [];
        if (calProvider === "GOOGLE") {
          const res = await fetch(
            `https://www.googleapis.com/calendar/v3/calendars/primary/events?` +
            new URLSearchParams({ timeMin, timeMax, singleEvents: "true", orderBy: "startTime", maxResults: "200" }).toString(),
            { headers: { Authorization: `Bearer ${calToken}` } }
          );
          if (res.ok) { const d = await res.json(); calEvents = d.items ?? []; }
        } else {
          const res = await fetch(
            `https://graph.microsoft.com/v1.0/me/calendarView?` +
            new URLSearchParams({ startDateTime: timeMin, endDateTime: timeMax, $top: "200" }).toString(),
            { headers: { Authorization: `Bearer ${calToken}` } }
          );
          if (res.ok) { const d = await res.json(); calEvents = d.value ?? []; }
        }

        const now = new Date();
        const total = calEvents.length;
        const cancelled = calEvents.filter((e: any) => e.status === "cancelled" || e.isCancelled).length;
        const past = calEvents.filter((e: any) => {
          const s = e.start?.dateTime || e.start?.date || "";
          return new Date(s) < now;
        }).length;
        const attended = past - cancelled;
        const rate = total > 0 ? Math.round((attended / total) * 100) : 0;

        return JSON.stringify({ total, attended, cancelled, pending: total - past, attendanceRate: rate, period: input.period, provider: calProvider });
      }

      case "get_cancellation_patterns":
      case "get_busiest_slots": {
        const { zone, days, between } = await pastAgendaDays(tenantId, input.period);
        const visits = await prisma.appointment.findMany({
          where: { tenantId, deletedAt: null, appointmentDate: between },
          select: { appointmentDate: true, status: true },
        });
        const figures = toolName === "get_busiest_slots" ? busiestSlots(visits, zone) : cancellationsByWeekday(visits, zone);
        return JSON.stringify({ period: input.period, from: days.fromKey, to: days.toKey, ...figures });
      }

      // ── NEGOCIO, CATÁLOGO, AGENDA Y MENSAJES ────────────
      case "get_business_profile": {
        const tenant = await prisma.tenant.findUnique({
          where: { id: tenantId },
          select: { name: true, businessInfo: true, ownerName: true, hasPhysicalLocation: true, address: true, businessHours: true },
        });
        if (!tenant) return JSON.stringify({ error: "tenant_not_found" });
        return JSON.stringify({
          name: tenant.name,
          description: tenant.businessInfo,
          owner: tenant.ownerName,
          address: tenant.hasPhysicalLocation ? tenant.address : null,
          schedule: formatBusinessHours(parseBusinessHours(tenant.businessHours)),
        });
      }

      case "search_products": {
        const query = typeof input.query === "string" ? input.query.trim().slice(0, 80) : "";
        const category = typeof input.category === "string" ? input.category.trim().slice(0, 80) : "";
        const products = await prisma.product.findMany({
          where: {
            tenantId,
            isActive: true,
            deletedAt: null,
            ...(query ? { name: { contains: query, mode: "insensitive" } } : {}),
            ...(category ? { category: { equals: category, mode: "insensitive" } } : {}),
          },
          orderBy: { name: "asc" },
          take: Math.min(Number(input.limit) || 20, 50),
          // Only public catalog fields. serviceConfig and images stay out.
          select: { name: true, description: true, price: true, priceMode: true, category: true, itemType: true, durationMinutes: true, stock: true, visitModes: true },
        });
        return JSON.stringify({
          count: products.length,
          products: products.map((p) => ({
            name: p.name,
            description: p.description,
            ...priceFieldsFor(p, "es"),
            category: p.category,
            type: p.itemType,
            durationMinutes: p.durationMinutes,
            // IN_PERSON, ONLINE or BOTH; null means it follows the business setting.
            visitModes: p.visitModes,
            stock: p.itemType === "PHYSICAL" ? p.stock : null,
          })),
        });
      }

      case "get_schedule_availability": {
        const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { businessHours: true, timeZone: true } });
        if (!tenant) return JSON.stringify({ error: "tenant_not_found" });
        const zone = usableTimeZone(tenant.timeZone);
        const dateKey = input.date && DATE_KEY.test(input.date) ? input.date : clinicDateKeyOf(new Date(), zone);

        let duration = 30;
        let serviceId: string | null = null;
        if (input.productName) {
          const service = await prisma.product.findFirst({
            where: { tenantId, isActive: true, deletedAt: null, name: { contains: String(input.productName).slice(0, 80), mode: "insensitive" } },
            select: { id: true, durationMinutes: true },
          });
          serviceId = service?.id ?? null;
          if (service?.durationMinutes) duration = service.durationMinutes;
        }

        // Same rule as the public booking: free only when no appointment or calendar event overlaps the slot.
        const candidates = daySlots(parseBusinessHours(tenant.businessHours), dateKey, duration).filter((time) =>
          isRealClinicTime(dateKey, time, zone),
        );
        const busy = await getBusyPeriods(tenantId, dateKey, zone);
        const isFree = await slotChecker(prisma, tenantId, serviceId);
        const now = Date.now();
        const availableTimes = candidates.filter((time) => {
          const start = new Date(clinicDateTime(dateKey, time, zone));
          if (start.getTime() <= now) return false;
          return isFree(busy, start, new Date(start.getTime() + duration * 60000));
        });
        return JSON.stringify({ date: dateKey, durationMinutes: duration, availableTimes });
      }

      case "get_confirmation_status": {
        const zone = await getTenantTimeZone(tenantId);
        const todayKey = clinicDateKeyOf(new Date(), zone);
        const fromKey = input.period === "tomorrow" ? addClinicDays(todayKey, 1) : todayKey;
        const toKey = input.period === "today" ? todayKey : input.period === "tomorrow" ? fromKey : addClinicDays(todayKey, 6);
        const appointments = await prisma.appointment.findMany({
          where: {
            tenantId,
            deletedAt: null,
            appointmentDate: { gte: clinicDayRange(fromKey, zone).gte, lt: clinicDayRange(toKey, zone).lt },
          },
          select: { status: true, appointmentDate: true, confirmationRequestedAt: true, customerConfirmedAt: true, autoReleasedAt: true },
        });
        const now = new Date();
        // Counts only: no names, phones or notes.
        return JSON.stringify({
          period: input.period,
          total: appointments.length,
          confirmed: appointments.filter((a) => a.customerConfirmedAt).length,
          awaitingConfirmation: appointments.filter(
            (a) => confirmationState(a) === "waiting" && (a.status === "PENDING" || a.status === "CONFIRMED") && a.appointmentDate > now
          ).length,
          autoReleased: appointments.filter((a) => a.autoReleasedAt).length,
          cancelled: appointments.filter((a) => a.status === "CANCELLED" && !a.autoReleasedAt).length,
        });
      }

      case "get_whatsapp_summary": {
        const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
        const [chats, unreadChats, botPausedChats, messagesReceivedLast24h, chatsNeedingHelp] = await Promise.all([
          prisma.whatsAppChat.count({ where: { tenantId } }),
          prisma.whatsAppChat.count({ where: { tenantId, unreadCount: { gt: 0 } } }),
          prisma.whatsAppChat.count({ where: { tenantId, botEnabled: false } }),
          prisma.whatsAppMessage.count({ where: { tenantId, fromMe: false, timestamp: { gte: since } } }),
          prisma.whatsAppChat.count({ where: { tenantId, helpPriority: { gt: 0 }, helpTakenAt: null } }),
        ]);
        // Counts only. Message text is never read here.
        return JSON.stringify({ chats, unreadChats, botPausedChats, messagesReceivedLast24h, chatsNeedingHelp });
      }

      default:
        return JSON.stringify({ error: "Consulta no disponible." });
    }
  } catch (error) {
    console.error(`Error en tool ${toolName}:`, error);
    return JSON.stringify({ error: "No se pudo consultar ese dato. Intenta de nuevo." });
  }
}
