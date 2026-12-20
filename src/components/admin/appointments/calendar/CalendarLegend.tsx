"use client";
// src/components/admin/appointments/calendar/CalendarLegend.tsx
// What each color of the calendar means (#226): a swatch, its icon and its word, in the order of a visit's life.
import { useTranslation } from "@/i18n";
import { LEGEND_LOOKS } from "@/lib/agenda-event-look";
import { LOOK_STYLE } from "../statusStyle";

export default function CalendarLegend() {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="agenda-legend-title" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-gray-600 dark:text-gray-300">
      <h2 id="agenda-legend-title" className="text-xs font-medium text-gray-500 dark:text-gray-400">
        {t.agenda.calendarView.legendTitle}
      </h2>
      <ul className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {LEGEND_LOOKS.map((look) => {
          const style = LOOK_STYLE[look];
          const Icon = style.icon;
          return (
            <li key={look} className="inline-flex items-center gap-1.5">
              <span className={`inline-flex h-4 w-4 items-center justify-center rounded border ${style.swatch}`} aria-hidden="true">
                <Icon size={10} />
              </span>
              {style.label ? t.agenda[style.label] : t.agenda.calendarView.legendDeleted}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
