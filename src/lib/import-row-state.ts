// src/lib/import-row-state.ts
// Ticket #201: the state one row of the import table shows and whether its box can be ticked. Only a complete row
// that is not already there can be ticked (plan section 6.2). The server's last answer wins over the screen's own
// check, until the person edits the row again. Pure and browser-safe.
import { checkRow, type RowEdits, type RowField, type RowProblem } from "@/lib/import-rows";
import type { RowOutcome } from "@/lib/appointment-import";
import type { MinorsPolicy } from "@/lib/minors-policy";

export type RowState = "ready" | "incomplete" | "already" | "imported" | "changed" | "failed" | "all_day";

export interface RowViewFlags {
  readonly importable: boolean;
  readonly already: boolean;
  readonly isPast: boolean;
}

/** The server's answer for a row, with the values it was given (to tell when the person edited it since). */
export type RowAnswer = {
  readonly outcome: RowOutcome;
  readonly problems?: RowProblem[];
  /** Warnings the server found (they never block), and the name already saved for the phone when it differs. */
  readonly warnings?: readonly string[];
  readonly storedName?: string;
} & Partial<Pick<RowEdits, RowField>>;

export interface RowStateResult {
  readonly state: RowState;
  readonly canTick: boolean;
  readonly problems: RowProblem[];
}

const FIELDS: readonly RowField[] = ["name", "phone", "productId", "status", "age", "email", "companionName"];

function editedSince(answer: RowAnswer, edits: RowEdits): boolean {
  return FIELDS.some((field) => field in answer && answer[field] !== edits[field]);
}

export function rowState(
  view: RowViewFlags,
  edits: RowEdits,
  answer: RowAnswer | undefined,
  serviceIds: ReadonlySet<string>,
  /** The business's minors policy (#177): a minor's companion is checked as the server checks it. */
  minorsPolicy?: MinorsPolicy
): RowStateResult {
  if (answer?.outcome === "created") return { state: "imported", canTick: false, problems: [] };
  if (view.already || answer?.outcome === "already") return { state: "already", canTick: false, problems: [] };
  if (!view.importable) return { state: "all_day", canTick: false, problems: [] };
  if (answer?.outcome === "changed") return { state: "changed", canTick: false, problems: [] };
  if (answer?.outcome === "invalid" && answer.problems && !editedSince(answer, edits)) {
    return { state: "incomplete", canTick: false, problems: answer.problems };
  }
  const check = checkRow(edits, { serviceIds, isPast: view.isPast, minorsPolicy });
  if (!check.ok) return { state: "incomplete", canTick: false, problems: check.problems };
  return { state: answer?.outcome === "failed" ? "failed" : "ready", canTick: true, problems: [] };
}

/** The fields the table pre-fills from the event title; the others are only what the person chose. */
type Prefilled = { readonly name: string; readonly phone: string };

/**
 * Reading the calendar again keeps only what the person changed (arch, 30-nov). A pre-filled field the person did
 * not touch takes what the event says now (the title may have been fixed in the calendar); a field written by hand
 * stays, and so does everything that is never pre-filled (service, status, age, email). A row that is gone is
 * dropped; a new row starts from what its title pre-fills.
 */
export function editsAfterReload<E extends Prefilled, R extends { readonly eventId: string; readonly prefill: Prefilled }>(
  previous: Readonly<Record<string, E>>,
  previousRows: readonly R[],
  rows: readonly R[],
  fresh: (row: R) => E
): Record<string, E> {
  const before = new Map(previousRows.map((row) => [row.eventId, row.prefill]));
  return Object.fromEntries(
    rows.map((row) => {
      const edit = previous[row.eventId];
      const filled = before.get(row.eventId);
      if (!edit || !filled) return [row.eventId, fresh(row)];
      return [
        row.eventId,
        {
          ...edit,
          name: edit.name === filled.name ? row.prefill.name : edit.name,
          phone: edit.phone === filled.phone ? row.prefill.phone : edit.phone,
        },
      ];
    })
  );
}

/** After a new read, a "changed" answer is cleared; the other answers of rows that still exist stay. */
export function answersAfterReload(
  previous: Readonly<Record<string, RowAnswer>>,
  rows: readonly { readonly eventId: string }[]
): Record<string, RowAnswer> {
  return Object.fromEntries(
    rows.flatMap((row) => {
      const answer = previous[row.eventId];
      return answer && answer.outcome !== "changed" ? [[row.eventId, answer]] : [];
    })
  );
}

/** After the server's check: ask to confirm only when at least one row can be imported; otherwise just say why. */
export function previewNextStep<C extends { readonly visits: number }>(counts: C): "confirm" | "nothing" {
  return counts.visits > 0 ? "confirm" : "nothing";
}

/**
 * How a row's date line reads: its hour whenever the event has one (also when it is already in Citas), "all day"
 * for an all-day event, and the reason it cannot be imported only when that still matters (not in Citas yet).
 */
export function whenShape(view: { readonly hidden: string | null; readonly already: boolean }): "timed" | "all_day" | "all_day_blocked" {
  if (view.hidden !== "all_day") return "timed";
  return view.already ? "all_day" : "all_day_blocked";
}
