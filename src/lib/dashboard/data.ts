// src/lib/dashboard/data.ts
// The dashboard's reads. Every query is filtered by the business, visits by deletedAt, and only the columns the
// numbers need are selected: no message text, no notes, no phone leaves the database for a chart.
import { prisma } from "@/lib/db";
import { parseBusinessHours } from "@/lib/business-hours";
import { IMPORT_CHANNEL } from "@/lib/calendar-import-rule";
import { addClinicDays, clinicDateKeyOf, clinicDateTime, clinicTimeOf } from "@/lib/clinic-time";
import { countedCustomer, countedVisits, newCustomerWhere } from "@/lib/dashboard/customers";
import { dashboardBlocks } from "@/lib/dashboard/layout";
import {
  channelSplit, confirmationFunnel, firstVisitsFromGroups, heatmap, heatmapOf, leadTimeSplit, messageTrend, modalitySplit,
  newVsReturning, salesByBucket, spaceOccupancy, speciesSplit, statusTrend, topCounts, visitSummary, type VisitRow,
} from "@/lib/dashboard/metrics";
import { buildPeriod, dayKeys, type DateWindow, type Period, type RangeKey } from "@/lib/dashboard/period";

/** Orders that were paid for, wherever they are on their way. */
const SOLD_STATUSES = ["PAID", "SHIPPED", "DELIVERED"] as const;
const TOP_LIMIT = 5;

const within = (date: Date, window: DateWindow) => date >= window.start && date < window.end;

export async function loadDashboard(tenantId: string, range: RangeKey, now: Date) {
  const tenant = await prisma.tenant.findUniqueOrThrow({
    where: { id: tenantId },
    select: {
      vertical: true,
      isBookingEnabled: true,
      timeZone: true,
      businessHours: true,
      connectedApps: { where: { provider: "WHATSAPP" }, select: { id: true } },
    },
  });
  const zone = tenant.timeZone;
  const counted = countedVisits(now, zone);
  const blocks = dashboardBlocks({
    vertical: tenant.vertical,
    isBookingEnabled: tenant.isBookingEnabled,
    hasWhatsApp: tenant.connectedApps.length > 0,
  });

  // "All time" starts at the oldest thing this business has.
  const oldest: Date[] = [];
  if (range === "allTime") {
    if (blocks.booking) {
      const visit = await prisma.appointment.aggregate({ where: { tenantId, deletedAt: null, ...counted }, _min: { appointmentDate: true } });
      if (visit._min.appointmentDate) oldest.push(visit._min.appointmentDate);
    }
    if (blocks.store) {
      const order = await prisma.order.aggregate({ where: { tenantId }, _min: { createdAt: true } });
      if (order._min.createdAt) oldest.push(order._min.createdAt);
    }
  }
  const firstKey = oldest.length > 0 ? clinicDateKeyOf(new Date(oldest.reduce((earliest, date) => Math.min(earliest, Number(date)), Infinity)), zone) : null;
  const period = buildPeriod(range, zone, now, firstKey);

  const [booking, store, whatsapp] = await Promise.all([
    blocks.booking ? loadBooking(tenantId, period, zone, now, blocks.usesPets, blocks.spaces, tenant.businessHours, counted) : null,
    blocks.store ? loadStore(tenantId, period, zone) : null,
    blocks.whatsapp ? loadWhatsApp(tenantId, period, zone) : null,
  ]);
  return { blocks, period, booking, store, whatsapp };
}

// Only the visits of the period and of the one before it.
type CountedWhere = ReturnType<typeof countedVisits>;

async function readVisits(tenantId: string, from: Date, to: Date, counted: CountedWhere): Promise<VisitRow[]> {
  const rows = await prisma.appointment.findMany({
    where: { tenantId, deletedAt: null, ...counted, appointmentDate: { gte: from, lt: to } },
    select: {
      id: true, status: true, appointmentDate: true, createdAt: true, bookingChannel: true, patientKey: true,
      productId: true, petId: true, modality: true, durationMinutes: true, confirmationRequestedAt: true,
      customerConfirmedAt: true, autoReleasedAt: true, pet: { select: { species: true } },
    },
  });
  return rows.map(({ pet, ...row }) => ({ ...row, species: pet?.species ?? null }));
}

// "New" and "returning" need each person's first visit ever: the database finds it, one row per person and pet.
async function readFirstVisits(tenantId: string, usesPets: boolean, counted: CountedWhere) {
  const group = async (bookingChannel?: string) => {
    const rows = await prisma.appointment.groupBy({
      by: ["patientKey", "petId"],
      where: { tenantId, deletedAt: null, ...counted, status: { not: "CANCELLED" }, bookingChannel },
      _min: { appointmentDate: true },
    });
    return rows.flatMap((r) =>
      r._min.appointmentDate ? [{ patientKey: r.patientKey, petId: r.petId, first: r._min.appointmentDate }] : [],
    );
  };
  const [all, imported] = await Promise.all([group(), group(IMPORT_CHANNEL)]);
  return firstVisitsFromGroups(all, imported, usesPets);
}

// Today's visits and the ones still to confirm, whatever range is on screen.
async function countOpenVisits(tenantId: string, zone: string, now: Date, counted: CountedWhere) {
  const today = clinicDateKeyOf(now, zone);
  const start = new Date(clinicDateTime(today, "00:00", zone));
  const end = new Date(clinicDateTime(addClinicDays(today, 1), "00:00", zone));
  const statuses = { in: ["PENDING" as const, "CONFIRMED" as const] };
  const [todayCount, toConfirm] = await Promise.all([
    prisma.appointment.count({
      where: { tenantId, deletedAt: null, ...counted, status: statuses, appointmentDate: { gte: start, lt: end } },
    }),
    prisma.appointment.count({
      where: { tenantId, deletedAt: null, ...counted, status: statuses, customerConfirmedAt: null, appointmentDate: { gte: start } },
    }),
  ]);
  const toConfirmToday = await prisma.appointment.count({
    where: { tenantId, deletedAt: null, ...counted, status: statuses, customerConfirmedAt: null, appointmentDate: { gte: start, lt: end } },
  });
  // Visits before today that nobody closed (still pending or confirmed), last 30 days. Imported ones count here, so the
  // team can close them; the numbers above leave an unconfirmed import out until it is confirmed.
  const openPast = await prisma.appointment.count({
    where: { tenantId, deletedAt: null, status: statuses, appointmentDate: { gte: new Date(start.getTime() - 30 * 86400000), lt: start } },
  });
  return { today: todayCount, toConfirm, toConfirmToday, openPast };
}

const UPCOMING_LIMIT = 8;

// The visits still ahead this week, soonest first: what the business has to be ready for.
async function readUpcoming(tenantId: string, now: Date, zone: string, counted: CountedWhere) {
  const today = clinicDateKeyOf(now, zone);
  const start = new Date(clinicDateTime(today, "00:00", zone));
  const end = new Date(clinicDateTime(addClinicDays(today, 7), "00:00", zone));
  const rows = await prisma.appointment.findMany({
    where: { tenantId, deletedAt: null, ...counted, status: { in: ["PENDING", "CONFIRMED"] }, appointmentDate: { gte: start, lt: end } },
    select: {
      id: true, appointmentDate: true, customerName: true, status: true,
      product: { select: { name: true } },
      pet: { select: { name: true, species: true } },
    },
    orderBy: { appointmentDate: "asc" },
    take: UPCOMING_LIMIT,
  });
  return rows.map((r) => ({
    id: r.id,
    day: clinicDateKeyOf(r.appointmentDate, zone),
    time: clinicTimeOf(r.appointmentDate, zone),
    name: r.customerName ?? "",
    service: r.product.name,
    pet: r.pet ? { name: r.pet.name, species: r.pet.species } : null,
    status: r.status,
  }));
}

async function namedServices(tenantId: string, services: ReturnType<typeof topCounts>) {
  const names = await prisma.product.findMany({
    where: { tenantId, id: { in: services.items.map((s) => s.key) } },
    select: { id: true, name: true },
  });
  return {
    items: services.items.map((s) => ({ key: names.find((n) => n.id === s.key)?.name ?? "", count: s.count })),
    others: services.others,
  };
}

async function loadSpaces(tenantId: string, visits: readonly VisitRow[], businessHours: unknown, period: Period) {
  const spaces = await prisma.resource.findMany({
    where: { tenantId },
    select: { id: true, name: true, places: true, products: { select: { productId: true, units: true } } },
    orderBy: { name: "asc" },
  });
  return spaces.length > 0
    ? spaceOccupancy(spaces, visits, parseBusinessHours(businessHours), dayKeys(period))
    : [];
}

async function loadBooking(
  tenantId: string,
  period: Period,
  zone: string,
  now: Date,
  usesPets: boolean,
  withSpaces: boolean,
  businessHours: unknown,
  counted: CountedWhere,
) {
  const [all, firsts, open] = await Promise.all([
    readVisits(tenantId, period.previous?.start ?? period.start, period.end, counted),
    readFirstVisits(tenantId, usesPets, counted),
    countOpenVisits(tenantId, zone, now, counted),
  ]);
  const current = all.filter((v) => within(v.appointmentDate, period));
  const previous = period.previous ? all.filter((v) => within(v.appointmentDate, period.previous!)) : null;

  const live = current.filter((v) => v.status !== "CANCELLED");
  const services = topCounts(live.map((v) => v.productId), TOP_LIMIT);
  return {
    upcoming: await readUpcoming(tenantId, now, zone, counted),
    ...open,
    summary: visitSummary(current, firsts, period, zone, usesPets),
    previous: previous && period.previous
      ? visitSummary(previous, firsts, { ...period, ...period.previous }, zone, usesPets)
      : null,
    status: statusTrend(current, period, zone),
    newVsReturning: newVsReturning(current, firsts, period, zone, usesPets),
    funnel: confirmationFunnel(current),
    heatmap: heatmap(current, zone),
    services: await namedServices(tenantId, services),
    channels: channelSplit(current),
    modality: modalitySplit(current),
    species: speciesSplit(current),
    leadTime: leadTimeSplit(current, zone),
    spaces: withSpaces ? await loadSpaces(tenantId, current, businessHours, period) : [],
  };
}

async function loadStore(tenantId: string, period: Period, zone: string) {
  const since = period.previous?.start ?? period.start;
  const orders = await prisma.order.findMany({
    where: { tenantId, createdAt: { gte: since, lt: period.end } },
    select: {
      id: true, status: true, total: true, createdAt: true, paymentMethod: true,
      items: { select: { quantity: true, product: { select: { name: true } } } },
      user: { select: { name: true, email: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  const sold = orders.filter((o) => (SOLD_STATUSES as readonly string[]).includes(o.status));
  const current = sold.filter((o) => within(o.createdAt, period));
  const previous = period.previous ? sold.filter((o) => within(o.createdAt, period.previous!)) : null;
  const inPeriod = orders.filter((o) => within(o.createdAt, period));
  const sum = (list: typeof sold) => list.reduce((total, o) => total + o.total, 0);

  const totalCustomers = await prisma.user.count({ where: countedCustomer(tenantId) });
  const newCustomers = await prisma.user.count({ where: newCustomerWhere(tenantId, period) });
  const ratings = await prisma.review.groupBy({
    by: ["rating"],
    where: { tenantId, createdAt: { gte: period.start, lt: period.end } },
    _count: { _all: true },
  });

  const units = current.flatMap((o) => o.items.flatMap((i) => Array<string>(Math.max(0, i.quantity)).fill(i.product.name)));
  const reviews = ratings.reduce((total, r) => total + r._count._all, 0);
  return {
    toPrepare: await prisma.order.count({ where: { tenantId, status: "PAID" } }),
    revenue: sum(current),
    previousRevenue: previous ? sum(previous) : null,
    orders: current.length,
    previousOrders: previous ? previous.length : null,
    customers: totalCustomers,
    newCustomers,
    sales: salesByBucket(current, period, zone),
    topProducts: topCounts(units, TOP_LIMIT),
    byStatus: topCounts(inPeriod.map((o) => o.status), 10).items,
    byPayment: topCounts(current.map((o) => o.paymentMethod ?? "UNKNOWN"), 10).items,
    ratings: [5, 4, 3, 2, 1].map((stars) => ({ stars, count: ratings.find((r) => r.rating === stars)?._count._all ?? 0 })),
    reviews,
    averageRating: reviews === 0 ? null : ratings.reduce((total, r) => total + r.rating * r._count._all, 0) / reviews,
    recent: current.slice(0, TOP_LIMIT).map((o) => ({
      id: o.id,
      name: o.user.name ?? o.user.email,
      items: o.items.length,
      total: o.total,
    })),
  };
}

async function loadWhatsApp(tenantId: string, period: Period, zone: string) {
  const [help, messages] = await Promise.all([
    prisma.whatsAppChat.groupBy({
      by: ["helpReason"],
      where: { tenantId, helpPriority: { gt: 0 } },
      _count: { _all: true },
    }),
    prisma.whatsAppMessage.findMany({
      // A reaction is not a message somebody has to answer. Group chats and broadcast lists are not customers: the sync
      // stores them too, so they are left out of the counts.
      where: {
        tenantId,
        type: { not: "reaction" },
        NOT: [{ remoteJid: { endsWith: "@g.us" } }, { remoteJid: { endsWith: "@broadcast" } }],
        timestamp: { gte: period.start, lt: period.end },
      },
      select: { timestamp: true, fromMe: true },
    }),
  ]);
  return {
    help: help
      .map((h) => ({ key: h.helpReason ?? "", count: h._count._all }))
      .sort((a, b) => b.count - a.count),
    received: messages.filter((m) => !m.fromMe).length,
    sent: messages.filter((m) => m.fromMe).length,
    trend: messageTrend(messages, period, zone),
    heatmap: heatmapOf(messages.filter((m) => !m.fromMe).map((m) => m.timestamp), zone),
  };
}

export type DashboardData = Awaited<ReturnType<typeof loadDashboard>>;
