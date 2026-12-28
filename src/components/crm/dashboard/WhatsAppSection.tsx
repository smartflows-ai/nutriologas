// src/components/crm/dashboard/WhatsAppSection.tsx
// What is waiting for a person on WhatsApp, and when customers write.
import type { DashboardData } from "@/lib/dashboard/data";
import { mergeByLabel } from "@/lib/dashboard/metrics";
import { HELP_REASONS, isHelpReason } from "@/lib/help-reasons";
import BarList from "./BarList";
import ChartCard from "./ChartCard";
import Heatmap from "./Heatmap";
import TimeChart from "./LazyTimeChart";
import { BRAND, BRAND_SOFT, GRID, bucketLabel, type Words } from "./shared";

export default function WhatsAppSection({ data, words }: { data: DashboardData; words: Words }) {
  const { t, d, locale } = words;
  const { whatsapp, period } = data;
  if (!whatsapp) return null;
  const reasons = t.crm.whatsapp.help.reason;
  // Two reasons can share a word ("Sin respuesta"): add them into one row.
  const help = mergeByLabel(whatsapp.help, (key) =>
    isHelpReason(key) ? reasons[HELP_REASONS[key].labelKey as keyof typeof reasons] : d.unknown,
  );
  const noMessages = whatsapp.received + whatsapp.sent === 0 ? d.emptyMessages : null;

  return (
    <div className={GRID}>
      <ChartCard title={d.helpNow} empty={help.length === 0 ? d.helpEmpty : null}>
        <BarList items={help.map((row) => ({ ...row, href: "/admin/whatsapp" }))} />
      </ChartCard>
      <ChartCard title={d.messagesTitle} empty={noMessages}>
        <TimeChart
          caption={d.messagesTitle}
          data={whatsapp.trend.map((m) => ({ label: bucketLabel(m.key, period, locale), received: m.received, sent: m.sent }))}
          series={[
            { key: "received", label: d.received, color: BRAND },
            { key: "sent", label: d.sent, color: BRAND_SOFT },
          ]}
        />
      </ChartCard>
      <ChartCard title={d.messageHours} description={d.heatmapDesc} empty={whatsapp.received === 0 ? d.emptyMessages : null}
        className="lg:col-span-2">
        <Heatmap data={whatsapp.heatmap} weekdays={d.weekdays} caption={d.messageHours} />
      </ChartCard>
    </div>
  );
}
