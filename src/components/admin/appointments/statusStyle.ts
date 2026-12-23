// src/components/admin/appointments/statusStyle.ts
// One source for what a visit status looks like, shared by the calendar block, the legend and the status chip of the
// list and the panel (#225, #226). Color is never the only signal: every look has an icon and a word.
// Plan colores-cita-espejo, part C (#255; owner D6, D10): without Google every tone comes from the brand (soft for
// scheduled and waiting, full for confirmed, gray and struck for cancelled; no fixed red). With Google, the active and
// cancelled looks are filled with Google's color of their state (`stateFillOf`, src/lib/agenda-state-color.ts) through
// `paintOf`; those Google tones are data, not theme, so they go in an inline style, as OwnColorDot does.
import type { CSSProperties } from "react";
import { CalendarDays, CalendarX2, Check, CheckCircle2, Clock, Hourglass, Trash2, UserX, X, type LucideIcon } from "lucide-react";
import type { AgendaLook } from "@/lib/agenda-event-look";
import type { StateFill } from "@/lib/agenda-state-color";

/** The word of each look, as a key of t.agenda (the same words as the card). */
export type LookLabelKey =
  | "statusScheduled"
  | "statusWaiting"
  | "statusConfirmed"
  | "statusCompleted"
  | "statusCancelled"
  | "statusNoShow"
  | "statusInCalendar"
  | "statusCancelledInCalendar";

export interface LookStyle {
  /** Fill, left edge and text of the calendar block. */
  readonly block: string;
  /** The small square of the legend. */
  readonly swatch: string;
  /** The status chip of the list card and the visit panel. */
  readonly chip: string;
  readonly icon: LucideIcon;
  /** null: the deleted look takes its word from t.agenda.calendarView.legendDeleted. */
  readonly label: LookLabelKey | null;
  /** The patient's name is struck through (cancelled). */
  readonly struck?: boolean;
}

// The brand's soft tone (scheduled, waiting): a thin neutral ring keeps the shape with a very light or very dark brand.
const SOFT_BLOCK = "bg-primary/15 border-l-primary text-gray-800 dark:text-gray-100 ring-1 ring-inset ring-black/10 dark:ring-white/15";
const SOFT_SWATCH = "bg-primary/15 border-primary";
const SOFT_CHIP = "bg-primary/15 text-gray-800 dark:text-gray-100 border-black/10 dark:border-white/15";
// Cancelled without a Google color: gray, faint and struck through (owner D10: no fixed red).
const GRAY_BLOCK = "bg-gray-100 dark:bg-gray-800/60 border-l-gray-300 dark:border-l-gray-600 text-gray-500 dark:text-gray-400";
const GRAY_SWATCH = "bg-gray-100 dark:bg-gray-800 border-gray-300 dark:border-gray-600";
const GRAY_CHIP = "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-300 dark:border-gray-600";

export const LOOK_STYLE: Record<AgendaLook, LookStyle> = {
  scheduled: { block: SOFT_BLOCK, swatch: SOFT_SWATCH, chip: SOFT_CHIP, icon: Clock, label: "statusScheduled" },
  // The same tone as scheduled (Google has no fourth state color): the hourglass and the word tell them apart.
  waiting: { block: SOFT_BLOCK, swatch: SOFT_SWATCH, chip: SOFT_CHIP, icon: Hourglass, label: "statusWaiting" },
  confirmed: {
    // The brand's full color with its own readable text (--on-primary). A neutral ring in dark mode (arch, #225): with
    // a very dark business color the fill alone would look like a free spot, and the phone week hides the word.
    block: "bg-primary border-l-black/25 text-[color:var(--on-primary)] ring-1 ring-inset ring-black/10 dark:ring-1 dark:ring-inset dark:ring-gray-500",
    swatch: "bg-primary border-black/10 dark:ring-1 dark:ring-gray-500",
    chip: "bg-primary text-[color:var(--on-primary)] border-black/10 dark:border-gray-500",
    icon: Check,
    label: "statusConfirmed",
  },
  completed: {
    block: "bg-gray-900/10 dark:bg-white/10 border-l-gray-900 dark:border-l-white text-gray-900 dark:text-white",
    swatch: "bg-gray-900/10 dark:bg-white/10 border-gray-900 dark:border-white",
    chip: "bg-gray-900/10 dark:bg-white/10 text-gray-900 dark:text-white border-gray-900/20 dark:border-white/20",
    icon: CheckCircle2,
    label: "statusCompleted",
  },
  cancelled: { block: GRAY_BLOCK, swatch: GRAY_SWATCH, chip: GRAY_CHIP, icon: X, label: "statusCancelled", struck: true },
  no_show: {
    block: "bg-gray-500/5 border-l-gray-300 dark:border-l-gray-600 text-gray-500 dark:text-gray-400",
    swatch: "bg-gray-500/5 border-gray-300 dark:border-gray-600",
    chip: "bg-gray-500/10 text-gray-500 dark:text-gray-400 border-gray-500/20",
    icon: UserX,
    label: "statusNoShow",
  },
  in_calendar: {
    block: "bg-white dark:bg-gray-900 border border-dashed border-gray-400 dark:border-gray-500 text-gray-700 dark:text-gray-200",
    swatch: "bg-white dark:bg-gray-900 border-dashed border-gray-400 dark:border-gray-500",
    chip: "bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-200 border-gray-300 dark:border-gray-600",
    icon: CalendarDays,
    label: "statusInCalendar",
  },
  cancelled_in_calendar: {
    block: "bg-white dark:bg-gray-900 border border-dashed border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400",
    swatch: "bg-white dark:bg-gray-900 border-dashed border-gray-300 dark:border-gray-600",
    chip: "bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-200 border-gray-300 dark:border-gray-600",
    icon: CalendarX2,
    label: "statusCancelledInCalendar",
    struck: true,
  },
  deleted: {
    block: "bg-white dark:bg-gray-900 border border-dashed border-gray-300 dark:border-gray-700 text-gray-500 dark:text-gray-400",
    swatch: "bg-white dark:bg-gray-900 border-dashed border-gray-300 dark:border-gray-700",
    chip: "bg-white dark:bg-gray-900 text-gray-500 dark:text-gray-400 border-gray-300 dark:border-gray-700",
    icon: Trash2,
    label: null,
  },
};

/** The edge of a Google fill: a thin neutral ring, so a light tone stays visible on white and a dark one on black. */
const GOOGLE_EDGE: Readonly<Record<keyof Pick<LookStyle, "block" | "swatch" | "chip">, string>> = {
  block: "border-l-black/25 ring-1 ring-inset ring-black/10 dark:ring-white/25",
  swatch: "border-black/10 dark:border-white/30",
  chip: "border-black/10 dark:border-white/25",
};

export interface LookPaint {
  readonly className: string;
  readonly style?: CSSProperties;
}

/** The classes and, with a Google fill, the inline tone of one part of a look. */
export function paintOf(look: AgendaLook, fill: StateFill, part: "block" | "swatch" | "chip"): LookPaint {
  if (fill.kind !== "google") return { className: LOOK_STYLE[look][part] };
  return { className: GOOGLE_EDGE[part], style: { backgroundColor: fill.hex, color: fill.text } };
}
