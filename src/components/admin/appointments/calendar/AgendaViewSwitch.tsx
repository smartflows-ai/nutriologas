"use client";
// src/components/admin/appointments/calendar/AgendaViewSwitch.tsx
// Month, week, day or list (#225). One row of buttons; the chosen one is pressed. 44 px tall on phones.
import { CalendarDays, CalendarRange, LayoutList, Square } from "lucide-react";
import { useTranslation } from "@/i18n";
import type { CalendarViewName } from "./AgendaCalendar";

export type AgendaViewName = CalendarViewName | "list";

interface Props {
  readonly value: AgendaViewName;
  readonly onChange: (view: AgendaViewName) => void;
}

export default function AgendaViewSwitch({ value, onChange }: Props) {
  const { t } = useTranslation();
  const options: { id: AgendaViewName; label: string; icon: typeof CalendarDays }[] = [
    { id: "dayGridMonth", label: t.agenda.calendarView.viewMonth, icon: CalendarDays },
    { id: "timeGridWeek", label: t.agenda.calendarView.viewWeek, icon: CalendarRange },
    { id: "timeGridDay", label: t.agenda.calendarView.viewDay, icon: Square },
    { id: "list", label: t.agenda.calendarView.viewList, icon: LayoutList },
  ];
  return (
    <div role="group" aria-label={t.agenda.calendarView.viewSwitch} className="inline-flex rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-0.5">
      {options.map(({ id, label, icon: Icon }) => {
        const active = value === id;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(id)}
            className={`inline-flex min-h-11 sm:min-h-8 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors ${
              active
                ? "bg-primary text-[color:var(--on-primary)]"
                : "text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
            }`}
          >
            <Icon size={15} aria-hidden="true" />
            {label}
          </button>
        );
      })}
    </div>
  );
}
