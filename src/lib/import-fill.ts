// src/lib/import-fill.ts
// Ticket #201 (owner, 30-nov): two helps to fill the import list faster. Neither ever overwrites what a person typed
// by hand in a row. Pure and browser-safe.
//  A. The name and phone typed in one row can be offered to the other rows with the same event title (the same
//     person booked on several days). Offered with a button, never copied on its own.
//  B. One service list above the rows fills every row with no service yet, and follows when it changes.

type NamePhone = { readonly name: string; readonly phone: string };

export interface FillRow {
  readonly eventId: string;
  readonly title: string;
  /** What the title pre-filled: a field still equal to it (or empty) was not written by hand. */
  readonly prefill: NamePhone;
  /** Only rows that can still be imported receive a copy (not already in Citas, imported, or all-day). */
  readonly copyable: boolean;
}

/** Two titles are the same when equal without extra spaces and without case; an empty title never matches. */
export function sameTitleKey(title: string | null | undefined): string | null {
  const key = (title ?? "").normalize("NFC").replace(/\s+/g, " ").trim().toLocaleLowerCase("es");
  return key === "" ? null : key;
}

const FIELDS = ["name", "phone"] as const;

function untouched(value: string, prefilled: string): boolean {
  return value === "" || value === prefilled;
}

/** True when a person typed the row's name or phone by hand. */
function typedByHand(edit: NamePhone, row: FillRow): boolean {
  return FIELDS.some((field) => edit[field] !== "" && edit[field] !== row.prefill[field]);
}

/** The fields a copy would change in a target row: untouched there and different from the source. */
function changedFields(source: NamePhone, target: NamePhone, targetRow: FillRow): (typeof FIELDS)[number][] {
  return FIELDS.filter(
    (field) => source[field] !== "" && untouched(target[field], targetRow.prefill[field]) && target[field] !== source[field]
  );
}

/** The other rows a copy from this row would change. Empty when there is nothing to offer. */
export function copyTargets<E extends NamePhone>(
  sourceId: string,
  rows: readonly FillRow[],
  edits: Readonly<Record<string, E>>
): string[] {
  const source = rows.find((row) => row.eventId === sourceId);
  const sourceEdit = edits[sourceId];
  const key = sameTitleKey(source?.title);
  if (!source || !sourceEdit || key === null || !typedByHand(sourceEdit, source)) return [];
  return rows
    .filter((row) => row.eventId !== sourceId && row.copyable && sameTitleKey(row.title) === key)
    .filter((row) => edits[row.eventId] && changedFields(sourceEdit, edits[row.eventId], row).length > 0)
    .map((row) => row.eventId);
}

/** Copies the source row's name and phone into the untouched fields of its targets; nothing else changes. */
export function copyFromRow<E extends NamePhone>(
  sourceId: string,
  rows: readonly FillRow[],
  edits: Readonly<Record<string, E>>
): Record<string, E> {
  const targets = new Set(copyTargets(sourceId, rows, edits));
  const source = edits[sourceId];
  const byId = new Map(rows.map((row) => [row.eventId, row]));
  return Object.fromEntries(
    Object.entries(edits).map(([id, edit]) => {
      const row = byId.get(id);
      if (!targets.has(id) || !row || !source) return [id, edit];
      const fields = changedFields(source, edit, row);
      return [id, fields.reduce((next, field) => ({ ...next, [field]: source[field] }), edit)];
    })
  );
}

/**
 * The service list above the rows: a row with no service, or still with the service the list had put, takes the new
 * one. A service a person chose by hand in a row stays.
 */
export function applyDefaultService<E extends { readonly productId: string }>(
  edits: Readonly<Record<string, E>>,
  previous: string,
  next: string
): Record<string, E> {
  return Object.fromEntries(
    Object.entries(edits).map(([id, edit]) => [
      id,
      edit.productId === "" || (previous !== "" && edit.productId === previous) ? { ...edit, productId: next } : edit,
    ])
  );
}
