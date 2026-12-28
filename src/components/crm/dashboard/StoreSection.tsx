// src/components/crm/dashboard/StoreSection.tsx
// The blocks of a business that sells goods: money, orders, products and reviews.
import { ReceiptText, ShoppingBag, Star, TrendingUp, Users } from "lucide-react";
import type { DashboardData } from "@/lib/dashboard/data";
import { formatPrice } from "@/lib/utils";
import BarList from "./BarList";
import ChartCard from "./ChartCard";
import StatTile from "./StatTile";
import TimeChart from "./LazyTimeChart";
import { BRAND, GRID, TILES_FIVE, bucketLabel, change, items, type Words } from "./shared";

interface PartProps {
  store: NonNullable<DashboardData["store"]>;
  words: Words;
}

export default function StoreSection({ data, words }: { data: DashboardData; words: Words }) {
  const { store, period } = data;
  if (!store) return null;
  return (
    <>
      <StoreTiles store={store} words={words} />
      <StoreCharts store={store} words={words} period={period} />
    </>
  );
}

function StoreTiles({ store, words }: PartProps) {
  const { d, locale } = words;
  const money = (value: number) => formatPrice(value, locale);
  const ticket = store.orders === 0 ? null : store.revenue / store.orders;
  return (
    <div className={TILES_FIVE}>
      <StatTile icon={TrendingUp} label={d.revenue} value={money(store.revenue)}
        delta={change(store.revenue, store.previousRevenue)} deltaLabel={d.vsPrevious} />
      <StatTile icon={ShoppingBag} label={d.soldOrders} value={String(store.orders)} sub={d.soldOrdersHint}
        delta={change(store.orders, store.previousOrders)} deltaLabel={d.vsPrevious} />
      <StatTile icon={ReceiptText} label={d.averageTicket} value={ticket === null ? d.noData : money(ticket)} />
      <StatTile icon={Users} label={d.totalCustomers} value={String(store.customers)} sub={`+${store.newCustomers} ${d.newInPeriod}`} />
      <StatTile icon={Star} label={d.avgReviews} value={store.averageRating === null ? d.noData : store.averageRating.toFixed(1)}
        sub={`${store.reviews} ${d.reviewsLabel}`} />
    </div>
  );
}

function StoreCharts({ store, words, period }: PartProps & { period: DashboardData["period"] }) {
  const { t, d, locale } = words;
  const statusName: Record<string, string> = {
    PENDING: t.crm.orders.status.pending, PAID: t.crm.orders.status.paid, SHIPPED: t.crm.orders.status.shipped,
    DELIVERED: t.crm.orders.status.delivered, CANCELLED: t.crm.orders.status.cancelled,
  };
  const paymentName: Record<string, string> = {
    CARD_CONEKTA: t.crm.orders.payment.card, OXXO_CONEKTA: t.crm.orders.payment.oxxo, PAYPAL: t.crm.orders.payment.paypal,
    UNKNOWN: d.unknown,
  };
  const noSales = store.orders === 0 ? d.emptySales : null;
  const products = store.topProducts.items.map((p) => ({ label: p.key, value: p.count }));
  return (
    <div className={GRID}>
      <ChartCard title={d.salesTitle} empty={noSales} className="lg:col-span-2">
        <TimeChart
          caption={d.salesTitle}
          money={{ locale }}
          data={store.sales.map((s) => ({ label: bucketLabel(s.key, period, locale), total: s.total }))}
          series={[{ key: "total", label: d.salesTitle, color: BRAND }]}
        />
      </ChartCard>
      <ChartCard title={d.topProducts} empty={noSales}>
        <BarList items={products} />
      </ChartCard>
      <ChartCard title={d.ordersByStatus} empty={store.byStatus.length === 0 ? d.emptyOrders : null}>
        <BarList items={items(store.byStatus, (key) => statusName[key] ?? d.unknown)} />
      </ChartCard>
      <ChartCard title={d.ordersByPayment} empty={noSales}>
        <BarList items={items(store.byPayment, (key) => paymentName[key] ?? d.unknown)} />
      </ChartCard>
      <ChartCard title={d.reviewsDist} empty={store.reviews === 0 ? d.emptyReviews : null} className="self-start">
        <RatingsCompact ratings={store.ratings} words={words} />
      </ChartCard>
      <RecentOrders store={store} words={words} />
    </div>
  );
}

// The star split in two lines: one stacked bar of the shares and one count per star. It stays short next to the
// payment card, and every count is still in text, so the bar is never the only signal.
function RatingsCompact({ ratings, words }: { ratings: PartProps["store"]["ratings"]; words: Words }) {
  const { d } = words;
  const total = ratings.reduce((sum, r) => sum + r.count, 0);
  return (
    <div>
      <div className="flex h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800" aria-hidden="true">
        {ratings.map((r) =>
          r.count === 0 ? null : (
            <span key={r.stars} className="h-full bg-[var(--chart-brand)] border-r border-[var(--chart-surface)] last:border-r-0"
              style={{ width: `${(r.count / total) * 100}%` }} />
          ),
        )}
      </div>
      <ul className="mt-3 grid grid-cols-5 gap-1 text-center">
        {ratings.map((r) => (
          <li key={r.stars} className="min-w-0">
            <p className="text-sm font-semibold text-gray-900 dark:text-white tabular-nums">{r.count}</p>
            <p className="flex items-center justify-center gap-0.5 text-[11px] text-gray-500 dark:text-gray-400">
              {r.stars}
              <Star size={10} aria-hidden="true" />
              <span className="sr-only">{r.stars === 1 ? d.star : d.stars}</span>
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RecentOrders({ store, words }: PartProps) {
  const { d, locale } = words;
  const money = (value: number) => formatPrice(value, locale);
  return (
    <ChartCard title={d.recentOrders} empty={store.recent.length === 0 ? d.emptyOrders : null} className="lg:col-span-2">
      <ul className="divide-y divide-gray-100 dark:divide-gray-800">
        {store.recent.map((order) => (
          <li key={order.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <div className="min-w-0">
              <p className="font-medium text-gray-900 dark:text-white break-words">{order.name}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">{order.items} {d.productsLabel}</p>
            </div>
            <span className="shrink-0 font-semibold text-gray-900 dark:text-white">{money(order.total)}</span>
          </li>
        ))}
      </ul>
    </ChartCard>
  );
}
