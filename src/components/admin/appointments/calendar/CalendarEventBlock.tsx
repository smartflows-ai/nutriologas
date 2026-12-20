"use client";
// src/components/admin/appointments/calendar/CalendarEventBlock.tsx
// One row of the agenda inside the calendar (#225): time, patient and service, with the status shown by color, an
// icon and a word (the word is read by screen readers and shown as the tooltip; #226). Free text is shown as is.
import { useTranslation } from "@/i18n";
import type { AgendaLook } from "@/lib/agenda-event-look";
import type { AppointmentItem } from "../types";
import { LOOK_STYLE } from "../statusStyle";

interface Props {
  readonly row: AppointmentItem;
  readonly look: AgendaLook;
  readonly timeText: string;
  /** Month view and all-day row: one line. */
  readonly compact: boolean;
  /** The day view has room: the status word shows beside the time (no tooltip on a phone). */
  readonly showWord?: boolean;
}

/** Up to this length a visit shows one line (time and name). */
const SHORT_MINUTES = 30;
/** From this length a visit also shows its service. */
const LONG_MINUTES = 60;

export default function CalendarEventBlock({ row, look, timeText, compact, showWord = false }: Props) {
  const { t } = useTranslation();
  const style = LOOK_STYLE[look];
  const Icon = style.icon;
  const word = style.label ? t.agenda[style.label] : t.agenda.calendarView.legendDeleted;
  const name = row.customerName || row.user?.name || t.agenda.patientFallback;
  // A calendar event repeats its title as "service": shown once.
  const productName = row.product?.name ?? "";
  const service = productName && productName !== name ? productName : "";
  const struck = style.struck ? "line-through" : "";
  // The block's height follows the visit's length: a short visit gets one line, so no line is cut in half
  // (owner, 2026-12-20: "se ven empalmadas").
  const lines = row.durationMinutes <= SHORT_MINUTES ? 1 : row.durationMinutes < LONG_MINUTES ? 2 : 3;

  if (compact || lines === 1) {
    return (
      <div title={`${word} · ${name}`} className={`flex h-full w-full min-w-0 items-start gap-1 overflow-hidden rounded border-l-[3px] px-1.5 py-1 text-[11px] leading-tight ${style.block}`}>
        <span className="agenda-event-head inline-flex shrink-0 items-center gap-1">
          <Icon size={11} className="shrink-0" aria-hidden="true" />
          {timeText && <span className="agenda-event-time font-semibold">{timeText}</span>}
        </span>
        <span className={`agenda-event-name truncate ${struck}`}>{name}</span>
        <span className="sr-only">{word}</span>
      </div>
    );
  }

  return (
    <div title={`${word} · ${name}${service ? ` · ${service}` : ""}`} className={`flex h-full w-full min-w-0 flex-col overflow-hidden rounded-md border-l-[3px] px-1.5 py-1 text-xs leading-tight ${style.block}`}>
      <div className="agenda-event-head flex min-w-0 items-center gap-1 font-semibold">
        <Icon size={12} className="shrink-0" aria-hidden="true" />
        <span className="agenda-event-time shrink-0">{timeText}</span>
        {showWord && <span className="agenda-event-time truncate font-normal opacity-90">· {word}</span>}
      </div>
      <div className={`agenda-event-name truncate font-medium ${struck}`}>{name}</div>
      {lines === 3 && service && <div className="agenda-event-service truncate opacity-80">{service}</div>}
      {!showWord && <span className="sr-only">{word}</span>}
    </div>
  );
}
