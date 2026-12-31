// src/lib/reminder-timing-rules.ts
// What the settings store and refuse for the two send times. Pure, no I/O, safe for the browser (the timing card) and
// the server (PATCH /api/tenants/reminders). Tests: tests/reminder-timing-rules.test.ts.
import { MIN_ANSWER_MINUTES, MIN_MESSAGE_GAP_MINUTES, effectiveTiming } from "./reminders";

export const CONFIRMATION_LEAD_LIMITS = { min: 60, max: 10080 } as const;
export const REMINDER_LEAD_LIMITS = { min: 30, max: 4320 } as const;

export interface StoredTiming {
  confirmationRequired: boolean;
  /** Null: the business never saved it (prisma/sql/48); both times are derived from the reminder lead. */
  confirmationLeadMinutes: number | null;
  reminderLeadMinutes: number;
  confirmationDeadlineMinutes: number;
  autoReleaseEnabled: boolean;
  /** Missing counts as on. */
  visitReminderEnabled?: boolean;
}

type ResolvedTiming = Omit<StoredTiming, "confirmationLeadMinutes"> & { confirmationLeadMinutes: number };

export interface TimingSave {
  /** The times as they will be after the save. */
  next: ResolvedTiming;
  /** Times to write besides the ones sent: both, the first time a business touches any of them. */
  write: { confirmationLeadMinutes?: number; reminderLeadMinutes?: number };
}

export function resolveTimingSave(current: StoredTiming, patch: Partial<StoredTiming>): TimingSave {
  const shown = effectiveTiming(current);
  const merged: ResolvedTiming = {
    confirmationRequired: patch.confirmationRequired ?? current.confirmationRequired,
    confirmationDeadlineMinutes: patch.confirmationDeadlineMinutes ?? current.confirmationDeadlineMinutes,
    autoReleaseEnabled: patch.autoReleaseEnabled ?? current.autoReleaseEnabled,
    visitReminderEnabled: patch.visitReminderEnabled ?? current.visitReminderEnabled ?? true,
    confirmationLeadMinutes: patch.confirmationLeadMinutes ?? shown.confirmationLeadMinutes,
    reminderLeadMinutes: patch.reminderLeadMinutes ?? shown.reminderLeadMinutes,
  };
  const touchesTimes =
    patch.confirmationLeadMinutes != null || patch.reminderLeadMinutes !== undefined || patch.confirmationRequired !== undefined;
  const write =
    current.confirmationLeadMinutes === null && touchesTimes
      ? { confirmationLeadMinutes: merged.confirmationLeadMinutes, reminderLeadMinutes: merged.reminderLeadMinutes }
      : {};
  return { next: merged, write };
}

/** "order": the request is not early enough before the reminder; "window": no time to answer before the release. */
export function timingProblem(t: ResolvedTiming): "order" | "window" | null {
  if (!t.confirmationRequired) return null;
  if (t.visitReminderEnabled !== false && t.confirmationLeadMinutes - t.reminderLeadMinutes < MIN_MESSAGE_GAP_MINUTES) return "order";
  if (t.autoReleaseEnabled && t.confirmationLeadMinutes - t.confirmationDeadlineMinutes < MIN_ANSWER_MINUTES) return "window";
  return null;
}
