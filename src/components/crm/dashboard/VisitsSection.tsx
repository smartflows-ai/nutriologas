// src/components/crm/dashboard/VisitsSection.tsx
// The appointment blocks: headline numbers, how they move over the period and how they break down. A period with no
// visits says so once, with the next step, instead of a row of zeros.
import { CalendarCheck, CalendarClock, CheckCircle2, UserPlus, UserX } from "lucide-react";
import type { DashboardData } from "@/lib/dashboard/data";
import BarList from "./BarList";
import ChartCard from "./ChartCard";
import Heatmap from "./Heatmap";
import TimeChart from "./LazyTimeChart";
import StatTile from "./StatTile";
import { BRAND, BRAND_MID, BRAND_SOFT, GRID, TILES, bucketLabel, change, items, percent, pointsChange, type Words } from "./shared";

interface Props {
  data: DashboardData;
  words: Words;
}

export default function VisitsSection({ data, words }: Props) {
  const { booking, blocks, period } = data;
  if (!booking) return null;
  const { d, locale } = words;
  const subject = d.subjects[blocks.subject];
  const { summary, previous } = booking;
  const label = (key: string) => bucketLabel(key, period, locale);
  const hasVisits = summary.total > 0 || booking.status.some((b) => b.cancelled > 0);
  const today = (
    <StatTile icon={CalendarClock} label={d.today} value={String(booking.today)} sub={`${booking.toConfirm} ${d.toConfirm}`} />
  );
  if (!hasVisits) {
    return (
      <>
        <div className={TILES}>{today}</div>
        <p className="card mb-4 text-sm text-gray-600 dark:text-gray-300">{d.emptyPeriodVisits}</p>
      </>
    );
  }

  const sumOf = (key: "completed" | "confirmed" | "pending" | "noShow" | "cancelled") =>
    booking.status.reduce((total, row) => total + row[key], 0);
  const live = summary.total === 0 ? d.emptyVisits : null;
  const channelName: Record<string, string> = {
    WHATSAPP: d.channelWHATSAPP, WEB: d.channelWEB, PANEL: d.channelPANEL, IMPORT: d.channelIMPORT, UNKNOWN: d.unknown,
  };
  const modalityName: Record<string, string> = { IN_PERSON: d.modalityIN_PERSON, ONLINE: d.modalityONLINE, UNKNOWN: d.unknown };
  const speciesName: Record<string, string> = {
    dog: d.speciesDog, cat: d.speciesCat, bird: d.speciesBird, rabbit: d.speciesRabbit, other: d.speciesOther, UNKNOWN: d.unknown,
  };
  const services = booking.services.items.map((s) => ({ label: s.key, value: s.count }));
  if (booking.services.others > 0) services.push({ label: d.others, value: booking.services.others });
  const lead = [
    { label: d.leadSameDay, value: booking.leadTime.sameDay },
    { label: d.leadWeek, value: booking.leadTime.week },
    { label: d.leadMonth, value: booking.leadTime.month },
    { label: d.leadMore, value: booking.leadTime.more },
  ];

  return (
    <>
      <div className={TILES}>
        {today}
        <StatTile icon={CalendarCheck} label={d.visits} value={String(summary.total)} sub={d.visitsHint}
          delta={change(summary.total, previous?.total)} deltaLabel={d.vsPrevious} />
        <StatTile icon={CheckCircle2} label={d.confirmedRate} value={percent(summary.confirmedRate, d.noData)} sub={d.confirmedHint}
          delta={pointsChange(summary.confirmedRate, previous?.confirmedRate)} deltaSuffix=" pts" deltaLabel={d.vsPrevious} />
        <StatTile icon={UserX} label={d.noShowRate} value={percent(summary.noShowRate, d.noData)} sub={d.noShowHint}
          delta={pointsChange(summary.noShowRate, previous?.noShowRate)} deltaSuffix=" pts" deltaLabel={d.vsPrevious} />
        <StatTile icon={UserPlus} label={subject.newCount} value={String(summary.newPeople)}
          sub={`${subject.returningShare}: ${percent(summary.returningShare, d.noData)}`}
          delta={change(summary.newPeople, previous?.newPeople)} deltaLabel={d.vsPrevious} />
      </div>

      <div className={GRID}>
        <ChartCard title={d.statusTitle} empty={null} className="lg:col-span-2">
          <TimeChart
            caption={d.statusTitle}
            data={booking.status.map(({ key, ...parts }) => ({ label: label(key), ...parts }))}
            series={[
              { key: "completed", label: d.statusCompleted, color: BRAND, total: sumOf("completed") },
              { key: "confirmed", label: d.statusConfirmed, color: BRAND_SOFT, total: sumOf("confirmed") },
              { key: "pending", label: d.statusPending, color: BRAND_MID, look: "dotted", total: sumOf("pending") },
              { key: "noShow", label: d.statusNoShow, color: "var(--chart-gray)", look: "hatched", total: sumOf("noShow") },
              { key: "cancelled", label: d.statusCancelled, color: "var(--chart-gray)", look: "outline", total: sumOf("cancelled") },
            ]}
          />
        </ChartCard>
        <ChartCard title={subject.mixTitle} empty={live}>
          <TimeChart
            caption={subject.mixTitle}
            data={booking.newVsReturning.map(({ key, ...parts }) => ({ label: label(key), ...parts }))}
            series={[
              { key: "fresh", label: subject.fresh, color: BRAND },
              { key: "returning", label: subject.returning, color: BRAND_MID, look: "outline" },
            ]}
          />
        </ChartCard>
        <ChartCard title={d.funnelTitle} empty={booking.funnel.asked === 0 ? d.funnelEmpty : null}>
          <BarList total={booking.funnel.asked} items={[
            { label: d.funnelAsked, value: booking.funnel.asked, text: String(booking.funnel.asked) },
            { label: d.funnelConfirmed, value: booking.funnel.confirmed, text: `${booking.funnel.confirmed} · ${percent(booking.funnel.confirmed / booking.funnel.asked, d.noData)}` },
            { label: d.funnelReleased, value: booking.funnel.released, text: `${booking.funnel.released} · ${percent(booking.funnel.released / booking.funnel.asked, d.noData)}` },
          ]} />
          <p className="mt-4 text-xs text-gray-500 dark:text-gray-400">{d.funnelNote}</p>
        </ChartCard>
        <ChartCard title={d.heatmapTitle} description={d.heatmapDesc} empty={live} className="lg:col-span-2">
          <Heatmap data={booking.heatmap} weekdays={d.weekdays} caption={d.heatmapTitle} />
        </ChartCard>
        <ChartCard title={d.servicesTitle} empty={live}>
          <BarList items={services} />
        </ChartCard>
        <ChartCard title={d.channelsTitle} empty={live}>
          <BarList items={items(booking.channels, (key) => channelName[key] ?? d.unknown)} />
        </ChartCard>
        {blocks.modality && (
          <ChartCard title={d.modalityTitle} empty={live}>
            <BarList items={items(booking.modality, (key) => modalityName[key] ?? d.unknown)} />
          </ChartCard>
        )}
        {blocks.species && (
          <ChartCard title={d.speciesTitle} empty={booking.species.length === 0 ? d.emptyVisits : null}>
            <BarList items={items(booking.species, (key) => speciesName[key] ?? d.speciesOther)} />
          </ChartCard>
        )}
        {blocks.leadTime && (
          <ChartCard title={d.leadTitle} empty={lead.every((l) => l.value === 0) ? d.emptyVisits : null}>
            <BarList items={lead} />
          </ChartCard>
        )}
        {booking.spaces.length > 0 && (
          <ChartCard title={d.spacesTitle} description={d.spacesDesc} className="lg:col-span-2">
            <BarList total={1} items={booking.spaces.map((s) => ({ label: s.name, value: s.share, text: percent(s.share, d.noData) }))} />
          </ChartCard>
        )}
      </div>
    </>
  );
}
