// src/lib/import-auto-tick.ts
// Ticket #219 (D3, D8, D10): in "Importar desde tu calendario" a row ticks itself when it is a visit to come, ready to
// import and on the page the person has open, so the person does not tick complete rows one by one. Only the open
// page (D10): name and phone are read from the event title and can be wrong, so a row nobody has seen never enters.
// Nothing is saved without the Import button and the "before saving" summary. A row unticked by hand stays unticked
// until that row is edited. Past rows (D8), rows of other pages and rows that failed to save never tick themselves.
// Pure rules: no React, no network.
import type { RowState } from "@/lib/import-row-state";

export interface AutoTickRow {
  readonly eventId: string;
  readonly isPast: boolean;
  readonly state: RowState;
  /** True when the row is on the page the person has open (D10); false on another page or hidden by a filter. */
  readonly onPage: boolean;
}

/** A visit to come, ready to import, and on the open page. */
export function autoTickable(row: AutoTickRow): boolean {
  return !row.isPast && row.state === "ready" && row.onPage;
}

/**
 * The selection with every auto-tickable row added, except the ones unticked by hand. It only adds: unticking an
 * incomplete or hidden row is done elsewhere, and a row ticked on another page stays ticked. Returns the same set
 * when nothing is added.
 * With `onlyEventId` (the screen opened from one event of the agenda, #225) only that row ticks itself: the person
 * asked for one visit, so the button must not say "Importar 6". A new read or other dates bring the rule back.
 */
export function withAutoTicks(
  selected: ReadonlySet<string>,
  rows: readonly AutoTickRow[],
  untickedByHand: ReadonlySet<string>,
  onlyEventId: string | null = null
): ReadonlySet<string> {
  const added = rows.filter(
    (row) =>
      (onlyEventId === null || row.eventId === onlyEventId) &&
      autoTickable(row) &&
      !selected.has(row.eventId) &&
      !untickedByHand.has(row.eventId)
  );
  return added.length === 0 ? selected : new Set([...Array.from(selected), ...added.map((row) => row.eventId)]);
}

/** A tick or untick by hand: an untick is remembered, a tick forgets an earlier untick. */
export function rememberToggle(untickedByHand: ReadonlySet<string>, eventId: string, on: boolean): ReadonlySet<string> {
  if (on) return forgetUntick(untickedByHand, eventId);
  return untickedByHand.has(eventId) ? untickedByHand : new Set([...Array.from(untickedByHand), eventId]);
}

/** Editing a row forgets its untick: once ready again, it ticks itself. Returns the same set when nothing changes. */
export function forgetUntick(untickedByHand: ReadonlySet<string>, eventId: string): ReadonlySet<string> {
  if (!untickedByHand.has(eventId)) return untickedByHand;
  return new Set(Array.from(untickedByHand).filter((id) => id !== eventId));
}

/**
 * True when both sets hold the same ids. The screen hands the open page's ids on every render; keeping the stored set
 * when they are equal stops a render that would hand them again, forever (the screen froze after #219).
 */
export function sameIds(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  return a.size === b.size && Array.from(a).every((id) => b.has(id));
}
