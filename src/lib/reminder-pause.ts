// src/lib/reminder-pause.ts
// The reminders can be turned off and on again (prisma/sql/43). A visit whose confirmation deadline passed while they
// were off is not released by the job when they come back on: its deadline is before the moment they were turned back
// on. The team decides it in Confirmaciones (a note says so). Pure: no database, no clock.

/** True when the deadline already passed before the reminders were turned back on. Null resume = never paused: false. */
export function expiredWhilePaused(deadline: Date | null | undefined, resumedAt: Date | null | undefined): boolean {
  return !!deadline && !!resumedAt && deadline.getTime() < resumedAt.getTime();
}
