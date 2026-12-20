// src/components/admin/appointments/statusStyle.ts
// One source for what a visit status looks like, shared by the card (list) and the calendar block (#225, #226).
// Status colors are semantic (pending, confirmed, cancelled), so they stay fixed and do not follow the tenant theme,
// except "confirmed", which is the business's own color. Color is never the only signal: every look has an icon and
// a word.
import { CalendarDays, CalendarX2, Check, CheckCircle2, Clock, Hourglass, Trash2, UserX, X, type LucideIcon } from "lucide-react";
import type { AgendaLook } from "@/lib/agenda-event-look";

export const STATUS_STYLE: Record<string, { bg: string; text: string; border: string; dot: string }> = {
  PENDING:   { bg: "bg-gray-500/10",    text: "text-gray-600 dark:text-gray-300", border: "border-gray-500/30", dot: "bg-gray-400" },
  CONFIRMED: { bg: "bg-primary/10",     text: "text-primary",     border: "border-primary/30",     dot: "bg-primary" },
  COMPLETED: { bg: "bg-gray-900/10 dark:bg-white/10", text: "text-gray-900 dark:text-white", border: "border-gray-900/20 dark:border-white/20", dot: "bg-gray-900 dark:bg-white" },
  CANCELLED: { bg: "bg-red-500/10",     text: "text-red-600 dark:text-red-400", border: "border-red-500/20", dot: "bg-red-500" },
  NO_SHOW:   { bg: "bg-gray-500/10",    text: "text-gray-400",    border: "border-gray-500/20",    dot: "bg-gray-300 dark:bg-gray-600" },
};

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
  readonly icon: LucideIcon;
  /** null: the deleted look takes its word from t.agenda.calendarView.legendDeleted. */
  readonly label: LookLabelKey | null;
  /** The patient's name is struck through (cancelled). */
  readonly struck?: boolean;
}

export const LOOK_STYLE: Record<AgendaLook, LookStyle> = {
  scheduled: {
    block: "bg-gray-100 dark:bg-gray-800 border-l-gray-400 dark:border-l-gray-500 text-gray-800 dark:text-gray-100",
    swatch: "bg-gray-100 dark:bg-gray-800 border-gray-400",
    icon: Clock,
    label: "statusScheduled",
  },
  waiting: {
    block: "bg-gray-100 dark:bg-gray-800 border-l-gray-500 dark:border-l-gray-400 text-gray-800 dark:text-gray-100",
    swatch: "bg-gray-100 dark:bg-gray-800 border-gray-500",
    icon: Hourglass,
    label: "statusWaiting",
  },
  confirmed: {
    // A neutral ring in dark mode (arch, #225): with a very dark business color the fill alone would look like a free
    // spot, and the phone week hides the word.
    block: "bg-primary/15 border-l-primary text-gray-900 dark:text-white dark:ring-1 dark:ring-inset dark:ring-gray-500",
    swatch: "bg-primary/15 border-primary dark:ring-1 dark:ring-gray-500",
    icon: Check,
    label: "statusConfirmed",
  },
  completed: {
    block: "bg-gray-900/10 dark:bg-white/10 border-l-gray-900 dark:border-l-white text-gray-900 dark:text-white",
    swatch: "bg-gray-900/10 dark:bg-white/10 border-gray-900 dark:border-white",
    icon: CheckCircle2,
    label: "statusCompleted",
  },
  cancelled: {
    block: "bg-red-500/10 border-l-red-500/60 text-red-700 dark:text-red-300",
    swatch: "bg-red-500/10 border-red-500/60",
    icon: X,
    label: "statusCancelled",
    struck: true,
  },
  no_show: {
    block: "bg-gray-500/5 border-l-gray-300 dark:border-l-gray-600 text-gray-500 dark:text-gray-400",
    swatch: "bg-gray-500/5 border-gray-300 dark:border-gray-600",
    icon: UserX,
    label: "statusNoShow",
  },
  in_calendar: {
    block: "bg-white dark:bg-gray-900 border border-dashed border-gray-400 dark:border-gray-500 text-gray-700 dark:text-gray-200",
    swatch: "bg-white dark:bg-gray-900 border-dashed border-gray-400 dark:border-gray-500",
    icon: CalendarDays,
    label: "statusInCalendar",
  },
  cancelled_in_calendar: {
    block: "bg-white dark:bg-gray-900 border border-dashed border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400",
    swatch: "bg-white dark:bg-gray-900 border-dashed border-gray-300 dark:border-gray-600",
    icon: CalendarX2,
    label: "statusCancelledInCalendar",
    struck: true,
  },
  deleted: {
    block: "bg-white dark:bg-gray-900 border border-dashed border-gray-300 dark:border-gray-700 text-gray-500 dark:text-gray-400",
    swatch: "bg-white dark:bg-gray-900 border-dashed border-gray-300 dark:border-gray-700",
    icon: Trash2,
    label: null,
  },
};
