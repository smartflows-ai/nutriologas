// src/lib/native-calendar-mismatch-marks.ts
// Ticket #245, D2: which visits of the agenda carry the warning "the Google event is not this visit any more".
// The agenda read already holds the primary calendar's events of the range; a visit whose event is not among them (it
// may be in another month, deleted, or in another account) is looked up by id, a few at a time. Pure: the lookup is
// injected, so no Google and no database are needed. Read only: nothing here writes to a calendar.
import { isWatchedVisit, nativeMismatchOf, type NativeMismatch, type WatchableVisit } from "@/lib/native-calendar-mismatch";

/** Lookups by id per request: a business that changed Google account would otherwise read one event per visit. */
export const NATIVE_MISMATCH_READ_CAP = 25;
const READ_BATCH = 5;

export interface MarkableVisit extends WatchableVisit {
  readonly id: string;
}

export interface MismatchMarksInput {
  readonly visits: readonly MarkableVisit[];
  /** The primary calendar's events of the range, by id; null when Google was not read (no warning, no lookup). */
  readonly facts: ReadonlyMap<string, unknown> | null;
  readonly now: Date;
  /** The event as Google holds it, or null when it is gone. Any other failure throws and leaves that visit unmarked. */
  readonly readEvent: (eventId: string) => Promise<unknown>;
  readonly cap?: number;
}

/** The warning of each visit that has one, by visit id. A failed lookup, or one past the cap, marks nothing. */
export async function nativeMismatchMarks(input: MismatchMarksInput): Promise<Map<string, NativeMismatch>> {
  const marks = new Map<string, NativeMismatch>();
  const { facts, now } = input;
  if (!facts) return marks;

  const watched = input.visits
    .filter((visit) => isWatchedVisit(visit, now))
    .sort((a, b) => a.appointmentDate.getTime() - b.appointmentDate.getTime());

  const toRead: MarkableVisit[] = [];
  for (const visit of watched) {
    const eventId = visit.externalEventId as string;
    if (!facts.has(eventId)) {
      toRead.push(visit);
      continue;
    }
    const mark = nativeMismatchOf(visit, facts.get(eventId));
    if (mark) marks.set(visit.id, mark);
  }

  // Nearest visits first, so a business with many unreadable links still sees the ones that matter soonest.
  const limited = toRead.slice(0, input.cap ?? NATIVE_MISMATCH_READ_CAP);
  for (let i = 0; i < limited.length; i += READ_BATCH) {
    await Promise.all(
      limited.slice(i, i + READ_BATCH).map(async (visit) => {
        try {
          const mark = nativeMismatchOf(visit, await input.readEvent(visit.externalEventId as string));
          if (mark) marks.set(visit.id, mark);
        } catch {
          // The lookup failed: leave the visit unmarked rather than say the event is gone.
        }
      }),
    );
  }
  return marks;
}
