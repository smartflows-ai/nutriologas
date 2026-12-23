"use client";
// src/components/admin/appointments/calendar/CalendarEventBlock.tsx
// One row of the agenda inside the calendar (#225): time, patient and service, with the status shown by color, an
// icon and a word (the word is read by screen readers and shown as the tooltip; #226). Free text is shown as is.
// The fill follows the business's colors (plan colores-cita-espejo, part C): Google's color of the state with Google
// connected, the visit's own color while it is active, else the brand's tone (statusStyle.ts, paintOf).
import { AlertTriangle } from "lucide-react";
import { useTranslation } from "@/i18n";
import { nativeMismatchLabel, shownNativeMismatch } from "@/lib/native-calendar-mismatch";
import type { AgendaLook } from "@/lib/agenda-event-look";
import type { AppointmentItem } from "../types";
import { LOOK_STYLE, paintOf } from "../statusStyle";
import { useStateFill } from "../AgendaColors";
import OwnColorDot, { useColorName } from "../OwnColorDot";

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

/** The small warning icon of a visit whose Google event no longer is the visit (#245): an icon only, never text. */
function NativeMismatchMark({ label, size }: { readonly label: string; readonly size: number }) {
  return (
    <span role="img" aria-label={label} className="inline-flex shrink-0">
      <AlertTriangle size={size} aria-hidden="true" />
    </span>
  );
}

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
  // The visit's own color (plan color-de-cita): a dot beside the status icon; its name goes to the tooltip and to
  // screen readers. The status keeps its own fill, icon and word.
  const colorName = useColorName();
  const ownColor = row.calendarColor?.colorId ?? null;
  const colorText = ownColor ? t.agenda.ownColor.chip.replace("{name}", colorName(ownColor)) : "";
  // A visit made in the app whose Google event was moved or removed (#245): the same icon at every length and in the
  // month view, so a short block does not lose it; its words go to the tooltip and to screen readers.
  const mismatch = shownNativeMismatch(row);
  const mismatchText = mismatch ? nativeMismatchLabel(mismatch, t.agenda.nativeMismatch) : "";
  // The fill: the same color Google shows for this state (or the own color), with a readable text on it.
  const fill = useStateFill(look, ownColor);
  const paint = paintOf(look, fill, "block");
  // A Google tone only just reaches 4.5:1 with full text: a faded line would fall under it (browser view, 22-dic).
  const faded = fill.kind === "google" ? "" : "opacity-80";
  const tip = [word, name, service, colorText, mismatchText].filter(Boolean).join(" · ");
  // The block's height follows the visit's length: a short visit gets one line, so no line is cut in half
  // (owner, 2026-12-20: "se ven empalmadas").
  const lines = row.durationMinutes <= SHORT_MINUTES ? 1 : row.durationMinutes < LONG_MINUTES ? 2 : 3;

  if (compact || lines === 1) {
    return (
      <div title={tip} className={`flex h-full w-full min-w-0 items-start gap-1 overflow-hidden rounded border-l-[3px] px-1.5 py-1 text-[11px] leading-tight ${paint.className}`} style={paint.style}>
        <span className="agenda-event-head inline-flex shrink-0 items-center gap-1">
          <Icon size={11} className="shrink-0" aria-hidden="true" />
          {ownColor && <OwnColorDot colorId={ownColor} size={8} />}
          {mismatch && <NativeMismatchMark label={mismatchText} size={11} />}
          {timeText && <span className="agenda-event-time font-semibold">{timeText}</span>}
        </span>
        <span className={`agenda-event-name truncate ${struck}`}>{name}</span>
        <span className="sr-only">{word}</span>
        {colorText && <span className="sr-only">{colorText}</span>}
      </div>
    );
  }

  return (
    <div title={tip} className={`flex h-full w-full min-w-0 flex-col overflow-hidden rounded-md border-l-[3px] px-1.5 py-1 text-xs leading-tight ${paint.className}`} style={paint.style}>
      <div className="agenda-event-head flex min-w-0 items-center gap-1 font-semibold">
        <Icon size={12} className="shrink-0" aria-hidden="true" />
        {ownColor && <OwnColorDot colorId={ownColor} size={9} />}
        {mismatch && <NativeMismatchMark label={mismatchText} size={12} />}
        <span className="agenda-event-time shrink-0">{timeText}</span>
        {showWord && <span className={`agenda-event-time truncate font-normal ${fill.kind === "google" ? "" : "opacity-90"}`}>· {word}</span>}
      </div>
      <div className={`agenda-event-name truncate font-medium ${struck}`}>{name}</div>
      {lines === 3 && service && <div className={`agenda-event-service truncate ${faded}`}>{service}</div>}
      {!showWord && <span className="sr-only">{word}</span>}
      {colorText && <span className="sr-only">{colorText}</span>}
    </div>
  );
}
