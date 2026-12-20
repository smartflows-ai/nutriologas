"use client";
// src/components/admin/appointments/calendar/SlotPickCard.tsx
// Ticket #225 (owner, 2026-12-20): the card that confirms a tapped spot of the agenda calendar before "Nueva cita"
// opens: the day and the time, a line when the spot has passed or is outside the opening hours, and the choices.
// Beside the tap on larger screens, at the bottom of the screen on phones. Escape or a tap outside closes it.
import { useEffect, useRef } from "react";
import { CalendarPlus, X } from "lucide-react";
import { useTranslation } from "@/i18n";
import type { SlotPick, SlotPickFacts } from "@/lib/agenda-slot-pick";

const CARD_WIDTH = 288;
/** Room kept for the card's height when it is placed near the bottom of the window. */
const CARD_ROOM = 190;
const EDGE = 12;
const GAP = 8;

interface Props {
  readonly pick: SlotPick;
  readonly facts: SlotPickFacts;
  /** The tapped day's column (its left and right edges) and the tap's height, in the window; null puts the card at
   * the bottom (phones). The card sits beside the column, so the marked spot stays in sight. */
  readonly anchor: { readonly left: number; readonly right: number; readonly y: number } | null;
  readonly locale: string;
  readonly onCreate: () => void;
  /** Month view: opens that day in "Día". */
  readonly onOpenDay?: () => void;
  readonly onClose: () => void;
}

/** "jueves, 17 de diciembre" for a business day, whatever the browser's zone. */
function dayText(day: string, locale: string): string {
  const text = new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${day}T12:00:00Z`));
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "10:30 a. m." for a wall-clock time. */
function timeText(time: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { timeZone: "UTC", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(`1970-01-01T${time}:00Z`));
}

export default function SlotPickCard({ pick, facts, anchor, locale, onCreate, onOpenDay, onClose }: Props) {
  const { t } = useTranslation();
  const tc = t.agenda.calendarView;
  const cardRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    // The main choice takes the focus (the last button: "Crear cita", else "Ver el día", else close).
    const buttons = cardRef.current?.querySelectorAll<HTMLElement>("button");
    buttons?.[buttons.length - 1]?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    // A tap outside closes it; a tap on another spot of the calendar opens that one instead.
    const onDown = (event: PointerEvent) => {
      if (cardRef.current && !cardRef.current.contains(event.target as Node)) onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown, true);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown, true);
    };
  }, []);

  const placed =
    anchor && typeof window !== "undefined"
      ? {
          left:
            anchor.right + GAP + CARD_WIDTH <= window.innerWidth - EDGE
              ? anchor.right + GAP
              : Math.max(EDGE, anchor.left - GAP - CARD_WIDTH),
          top: Math.min(Math.max(EDGE, anchor.y - 48), window.innerHeight - CARD_ROOM),
          width: CARD_WIDTH,
        }
      : undefined;
  const note = facts.isPast
    ? pick.time === null ? tc.pickPastDay : tc.pickPast
    : facts.outsideHours
      ? pick.time === null ? tc.pickClosedDay : tc.pickOutsideHours
      : null;

  return (
    <div
      ref={cardRef}
      role="dialog"
      aria-labelledby="slot-pick-title"
      style={{ ...placed, fontFamily: "var(--font-family-base), system-ui, sans-serif" }}
      className={`fixed z-[56] rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 shadow-lg ${
        placed ? "" : "inset-x-0 bottom-0 rounded-b-none pb-[max(1rem,env(safe-area-inset-bottom))]"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p id="slot-pick-title" className="flex items-center gap-1.5 text-sm font-semibold text-gray-900 dark:text-white">
            <CalendarPlus size={16} aria-hidden="true" />
            {tc.pickTitle}
          </p>
          <p className="mt-1 text-sm text-gray-700 dark:text-gray-200">
            {dayText(pick.day, locale)}
            {pick.time !== null && <> · {timeText(pick.time, locale)}</>}
          </p>
          {note && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{note}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={tc.close}
          className="-m-1 inline-flex h-11 w-11 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        {onOpenDay && (
          <button type="button" onClick={onOpenDay} className="btn-secondary min-h-11 sm:min-h-0 text-sm">
            {tc.pickOpenDay}
          </button>
        )}
        {facts.canCreate && (
          <button type="button" onClick={onCreate} className="btn-primary min-h-11 sm:min-h-0 text-sm">
            {pick.time === null ? tc.pickCreateDay : tc.pickCreateHere}
          </button>
        )}
      </div>
    </div>
  );
}
