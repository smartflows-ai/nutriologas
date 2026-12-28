// src/components/crm/dashboard/TodayPanel.tsx
// What the business has to act on today, first on the screen: the counts that need a person, then the visits ahead.
import { CalendarCheck, ClipboardCheck, MessageSquare, PackageCheck, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { DashboardData } from "@/lib/dashboard/data";
import ChartCard from "./ChartCard";
import type { Words } from "./shared";

interface Props {
  data: DashboardData;
  words: Words;
}

interface CounterProps {
  href: string;
  icon: LucideIcon;
  value: number;
  label: string;
}

function Counter({ href, icon: Icon, value, label }: CounterProps) {
  return (
    <Link href={href} className="card flex items-center justify-between gap-3 transition-colors hover:border-primary/40">
      <div className="min-w-0">
        <p className="text-2xl font-semibold text-gray-900 dark:text-white">{value}</p>
        <p className="text-sm text-gray-600 dark:text-gray-300">{label}</p>
      </div>
      <Icon size={20} className="shrink-0 text-[color:var(--primary-text)]" aria-hidden="true" />
    </Link>
  );
}

function whenOf(day: string, time: string, locale: string): string {
  const date = new Date(`${day}T12:00:00Z`).toLocaleDateString(locale, {
    weekday: "short", day: "numeric", month: "short", timeZone: "UTC",
  });
  return `${date} ${time}`;
}

export default function TodayPanel({ data, words }: Props) {
  const { d, locale } = words;
  const { booking, store, whatsapp } = data;
  const counters: CounterProps[] = [];
  if (booking) counters.push({ href: "/admin/citas", icon: CalendarCheck, value: booking.toConfirmToday, label: d.attentionConfirm });
  if (booking) counters.push({ href: "/admin/citas", icon: ClipboardCheck, value: booking.openPast, label: d.attentionOpenPast });
  if (whatsapp) {
    counters.push({
      href: "/admin/whatsapp", icon: MessageSquare, value: whatsapp.help.reduce((total, h) => total + h.count, 0), label: d.attentionChats,
    });
  }
  if (store) counters.push({ href: "/admin/pedidos", icon: PackageCheck, value: store.toPrepare, label: d.attentionOrders });
  if (!booking && counters.length === 0) return null;

  const speciesName: Record<string, string> = {
    dog: d.speciesDog, cat: d.speciesCat, bird: d.speciesBird, rabbit: d.speciesRabbit, other: d.speciesOther,
  };
  return (
    <section className="mb-8">
      <h2 className="text-base font-semibold text-gray-900 dark:text-white mb-3">{d.attentionTitle}</h2>
      {counters.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-4">
          {counters.map((c) => <Counter key={c.href} {...c} />)}
        </div>
      )}
      {booking && (
        <ChartCard title={d.upcomingTitle} description={d.upcomingDesc} empty={booking.upcoming.length === 0 ? d.upcomingEmpty : null}>
          <ul className="divide-y divide-gray-100 dark:divide-gray-800">
            {booking.upcoming.map((v) => {
              const species = v.pet?.species ? speciesName[v.pet.species] ?? d.speciesOther : null;
              const pet = v.pet ? `${v.pet.name}${species ? ` (${species})` : ""}` : null;
              return (
                <li key={v.id} className="flex items-start gap-3 py-2 text-sm">
                  <span className="w-28 shrink-0 font-semibold text-gray-900 dark:text-white">{whenOf(v.day, v.time, locale)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-gray-900 dark:text-white break-words">{v.name || d.unknown}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400 break-words">
                      {[v.service, pet].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs text-gray-600 dark:text-gray-300">
                    {v.status === "CONFIRMED" ? d.statusConfirmed : d.statusPending}
                  </span>
                </li>
              );
            })}
          </ul>
        </ChartCard>
      )}
    </section>
  );
}
