"use client";
// src/components/chat/TodayPanel.tsx
// What needs attention today: each row opens its screen or is asked to the assistant.
import Link from "next/link";
import { Calendar, CheckCircle2, ChevronRight, Clock, MessageSquare, Package, ShoppingBag, Sparkles, type LucideIcon } from "lucide-react";
import { useTranslation } from "@/i18n";
import { fill } from "@/lib/utils";
import type { TodayItem, TodayKey } from "@/lib/assistant/today";

const ICONS: Record<TodayKey, LucideIcon> = {
  visitsToday: Calendar,
  unconfirmedTomorrow: Clock,
  helpChats: MessageSquare,
  pendingOrders: ShoppingBag,
  lowStock: Package,
};

export default function TodayPanel({ items, onAsk }: { items: TodayItem[]; onAsk: (key: TodayKey) => void }) {
  const { t } = useTranslation();
  const a = t.crm.assistant;

  return (
    <section aria-labelledby="assistant-today">
      <h2 id="assistant-today" className="text-sm font-semibold text-gray-900 dark:text-white mb-2">{a.today}</h2>
      {items.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
          <CheckCircle2 size={16} className="text-[color:var(--primary-text)] shrink-0" />
          {a.allClear}
        </p>
      ) : (
        <ul className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 divide-y divide-gray-200 dark:divide-gray-800">
          {items.map((item) => {
            const Icon = ICONS[item.key];
            const label = a.items[item.key];
            return (
              <li key={item.key} className="flex items-center gap-1 pr-2">
                <Link href={item.href} className="flex flex-1 min-w-0 items-center gap-3 min-h-12 px-3 py-2 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-800/60">
                  <Icon size={16} className="text-[color:var(--primary-text)] shrink-0" />
                  <span className="flex-1 min-w-0 text-sm text-gray-700 dark:text-gray-200">{label}</span>
                  <span className="text-sm font-semibold tabular-nums text-gray-900 dark:text-white">{item.count}</span>
                  <ChevronRight size={16} className="text-gray-400 shrink-0" />
                </Link>
                <button
                  type="button"
                  onClick={() => onAsk(item.key)}
                  aria-label={fill(a.askAbout, { item: label })}
                  className="inline-flex items-center justify-center gap-1.5 min-h-11 min-w-11 px-2 rounded-lg text-xs font-medium text-[color:var(--primary-text)] hover:bg-gray-100 dark:hover:bg-gray-800 shrink-0"
                >
                  <Sparkles size={16} />
                  <span className="hidden sm:inline">{a.ask}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
