// src/lib/assistant/today.ts
// What the assistant screen shows before any question: the rows of today and the suggested questions. Pure.
// Which business sees what comes from dashboardBlocks(); nothing here compares the vertical's name.
import type { DashboardBlocks } from "@/lib/dashboard/layout";

export const LOW_STOCK_THRESHOLD = 10;
const MAX_SUGGESTIONS = 4;

export interface TodayCounts {
  visitsToday: number;
  unconfirmedTomorrow: number;
  helpChats: number;
  pendingOrders: number;
  lowStock: number;
}

export type TodayKey = keyof TodayCounts;

export interface TodayItem {
  key: TodayKey;
  count: number;
  href: string;
}

/** Each question and the tool that answers it: a question is offered only when its business has that tool. */
export const SUGGESTION_TOOL = {
  visitsToday: "get_appointments",
  confirmations: "get_confirmation_status",
  freeSlots: "get_schedule_availability",
  busiest: "get_busiest_slots",
  sales: "get_sales_summary",
  topProducts: "get_top_products",
  pendingOrders: "get_orders_by_status",
  lowStock: "get_low_stock_products",
  whatsapp: "get_whatsapp_summary",
  newCustomers: "get_customer_stats",
  catalog: "search_products",
  faqs: "get_faqs",
} as const;

export type SuggestionKey = keyof typeof SUGGESTION_TOOL;

/** The question behind the "ask" button of each row. */
export const ROW_QUESTION: Record<TodayKey, SuggestionKey> = {
  visitsToday: "visitsToday",
  unconfirmedTomorrow: "confirmations",
  helpChats: "whatsapp",
  pendingOrders: "pendingOrders",
  lowStock: "lowStock",
};

export function todayItems(blocks: DashboardBlocks, counts: TodayCounts): TodayItem[] {
  const rows: (TodayItem & { shown: boolean })[] = [
    // Today's visits show at zero too: an empty day is information.
    { key: "visitsToday", href: "/admin/citas", count: counts.visitsToday, shown: blocks.booking },
    { key: "unconfirmedTomorrow", href: "/admin/citas", count: counts.unconfirmedTomorrow, shown: blocks.booking && counts.unconfirmedTomorrow > 0 },
    { key: "helpChats", href: "/admin/whatsapp", count: counts.helpChats, shown: blocks.whatsapp && counts.helpChats > 0 },
    { key: "pendingOrders", href: "/admin/pedidos?status=PENDING", count: counts.pendingOrders, shown: blocks.store && counts.pendingOrders > 0 },
    { key: "lowStock", href: "/admin/productos", count: counts.lowStock, shown: blocks.store && counts.lowStock > 0 },
  ];
  return rows.filter((row) => row.shown).map(({ key, count, href }) => ({ key, count, href }));
}

export function suggestionKeys(blocks: DashboardBlocks, counts: TodayCounts | null): SuggestionKey[] {
  const waiting = (count: number | undefined) => (count ?? 0) > 0;
  const candidates: [SuggestionKey, boolean][] = [
    // What is waiting goes first.
    ["confirmations", blocks.booking && waiting(counts?.unconfirmedTomorrow)],
    ["pendingOrders", blocks.store && waiting(counts?.pendingOrders)],
    ["lowStock", blocks.store && waiting(counts?.lowStock)],
    ["whatsapp", blocks.whatsapp && waiting(counts?.helpChats)],
    ["visitsToday", blocks.booking],
    ["sales", blocks.store],
    ["freeSlots", blocks.booking],
    ["topProducts", blocks.store],
    ["newCustomers", true],
    ["busiest", blocks.booking],
    ["catalog", true],
    ["faqs", true],
  ];
  return candidates.filter(([, shown]) => shown).map(([key]) => key).slice(0, MAX_SUGGESTIONS);
}
