// Figures the model only has to write down. It used to count them from a cut list, which is where it goes wrong. Pure.
import { clinicDateKeyOf } from "@/lib/clinic-time";

export interface ServiceVisit {
  service: string;
  status: string;
  /** Null when the service has no fixed price. */
  price: number | null;
}

/** Per service: all its visits, those neither cancelled nor missed, and what those are worth. */
export function serviceTally(visits: readonly ServiceVisit[]) {
  const names = Array.from(new Set(visits.map((v) => v.service)));
  return names
    .map((service) => {
      const own = visits.filter((v) => v.service === service);
      const kept = own.filter((v) => v.status !== "CANCELLED" && v.status !== "NO_SHOW");
      return {
        service,
        booked: own.length,
        kept: kept.length,
        cancelled: own.filter((v) => v.status === "CANCELLED").length,
        noShow: own.filter((v) => v.status === "NO_SHOW").length,
        value: kept.some((v) => v.price === null) ? null : kept.reduce((sum, v) => sum + (v.price ?? 0), 0),
      };
    })
    .sort((a, b) => b.kept - a.kept || b.booked - a.booked);
}

export function statusTally(visits: readonly { status: string }[]): Record<string, number> {
  return visits.reduce<Record<string, number>>((tally, v) => ({ ...tally, [v.status]: (tally[v.status] ?? 0) + 1 }), {});
}

export interface SoldItem {
  productId: string;
  name: string;
  quantity: number;
  unitPrice: number;
}

export function productSales(items: readonly SoldItem[], limit: number) {
  const ids = Array.from(new Set(items.map((item) => item.productId)));
  return ids
    .map((id) => {
      const own = items.filter((item) => item.productId === id);
      return {
        name: own[0].name,
        unitsSold: own.reduce((sum, item) => sum + item.quantity, 0),
        revenue: own.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0),
      };
    })
    .sort((a, b) => b.unitsSold - a.unitsSold)
    .slice(0, limit);
}

export function revenueByDay(orders: readonly { total: number; createdAt: Date }[], zone: string) {
  const days = orders.reduce<Record<string, number>>((byDay, order) => {
    const key = clinicDateKeyOf(order.createdAt, zone);
    return { ...byDay, [key]: (byDay[key] ?? 0) + order.total };
  }, {});
  return Object.entries(days).map(([date, revenue]) => ({ date, revenue }));
}
