"use client";
// src/components/admin/appointments/calendar/CalendarLegend.tsx
// What each color of the calendar means (#226): a swatch, its icon and its word, in the order of a visit's life. The
// swatches use the business's colors like the blocks (plan colores-cita-espejo, part C): Google's colors of the states
// with Google connected, the brand's tones without it. "Colores de citas" in /admin/negocio shows it as its preview,
// with the looks it passes and its own title.
import { useTranslation } from "@/i18n";
import { LEGEND_LOOKS, type AgendaLook } from "@/lib/agenda-event-look";
import { LOOK_STYLE, paintOf } from "../statusStyle";
import { useAgendaColors } from "../AgendaColors";
import { stateFillOf } from "@/lib/agenda-state-color";

interface Props {
  readonly looks?: readonly AgendaLook[];
  readonly title?: string;
}

export default function CalendarLegend({ looks = LEGEND_LOOKS, title }: Props) {
  const { t } = useTranslation();
  const colors = useAgendaColors();
  return (
    <section aria-labelledby="agenda-legend-title" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-gray-600 dark:text-gray-300">
      <h2 id="agenda-legend-title" className="text-xs font-medium text-gray-500 dark:text-gray-400">
        {title ?? t.agenda.calendarView.legendTitle}
      </h2>
      <ul className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {looks.map((look) => {
          const style = LOOK_STYLE[look];
          const Icon = style.icon;
          const paint = paintOf(look, stateFillOf(look, colors, null), "swatch");
          return (
            <li key={look} className="inline-flex items-center gap-1.5">
              <span className={`inline-flex h-4 w-4 items-center justify-center rounded border ${paint.className}`} style={paint.style} aria-hidden="true">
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
