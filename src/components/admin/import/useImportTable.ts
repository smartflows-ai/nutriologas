"use client";
// src/components/admin/import/useImportTable.ts
// Ticket #201: the state of the "import from your calendar" table. What a person writes lives only in this screen
// until it is imported (no drafts, owner 29-nov). Ticked rows are checked by the server ("preview") and then saved
// ("import") in parts of IMPORT_BATCH_MAX; a row the server returns keeps its reason and the others enter.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ImportCounts, RowResult } from "@/lib/appointment-import";
import type { ImportColor, ImportSeries, ImportViewRow } from "@/lib/import-view";
import { IMPORT_BATCH_MAX, type RowEdits } from "@/lib/import-rows";
import { answersAfterReload, editsAfterReload, previewNextStep, rowState, type RowAnswer, type RowStateResult } from "@/lib/import-row-state";
import { applyDefaultService, copyFromRow, copyTargets, type FillRow } from "@/lib/import-fill";
import { phoneParts } from "@/lib/import-phone";
import { DEFAULT_DIAL_CODE, defaultDialCodeForZone } from "@/lib/phone";
import type { MinorsPolicy } from "@/lib/minors-policy";
import { forgetUntick, rememberToggle, sameIds, withAutoTicks } from "@/lib/import-auto-tick";
import type { ImportFocus } from "@/lib/import-focus";

export interface ImportData {
  /** The calendar days read (business calendar, end day included). */
  readonly window: { readonly fromDay: string; readonly toDay: string };
  readonly timeZone: string;
  readonly truncated: boolean;
  readonly rows: ImportViewRow[];
  readonly series: ImportSeries[];
  readonly colors: (ImportColor & { readonly hex: string | null })[];
  readonly services: { readonly id: string; readonly name: string }[];
  /** The business's minors policy (#177): a soft warning per row and an optional companion, which must be a name. */
  readonly minorsPolicy?: MinorsPolicy;
}

export type EditableRow = Required<Pick<RowEdits, "name" | "phone" | "productId">> & {
  /** The dial code shown before the number; the full number (with it) is in `phone`. */
  dial: string;
  status: RowEdits["status"];
  age: string;
  email: string;
  /** Adult who comes with a minor (#177), optional. */
  companion: string;
};

export type Phase = "idle" | "checking" | "confirm" | "importing";

const EMPTY_COUNTS: ImportCounts = { visits: 0, newPatients: 0, warnings: 0, returned: 0 };

/**
 * A row as the table first shows it: what its title pre-fills, the business's dial code (or the one the title's
 * number carries), and the service of the list above (if any).
 */
function freshEdit(row: ImportViewRow, defaultService = "", defaultDial = DEFAULT_DIAL_CODE): EditableRow {
  return {
    name: row.prefill.name,
    phone: row.prefill.phone,
    dial: phoneParts(row.prefill.phone, defaultDial).dial,
    productId: defaultService,
    status: null,
    age: "",
    email: "",
    companion: "",
  };
}

/** The row as the check reads it: the companion under the name the server uses (#177). */
function checkedEdits(edit: EditableRow): EditableRow & Pick<RowEdits, "companionName"> {
  return { ...edit, companionName: edit.companion };
}

function chunks<T>(items: readonly T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));
}

function addCounts(a: ImportCounts, b: ImportCounts): ImportCounts {
  return { visits: a.visits + b.visits, newPatients: a.newPatients + b.newPatients, warnings: a.warnings + b.warnings, returned: a.returned + b.returned };
}

async function postBatch(mode: "preview" | "import", rows: unknown[]): Promise<{ rows: RowResult[]; counts: ImportCounts }> {
  const res = await fetch("/api/admin/import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode, rows }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof body?.error === "string" ? body.error : "internal_error");
  return body;
}

export function useImportTable(focus: ImportFocus | null = null) {
  const [data, setData] = useState<ImportData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [edits, setEdits] = useState<Record<string, EditableRow>>({});
  const [answers, setAnswers] = useState<Record<string, RowAnswer>>({});
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  // #219: rows unticked by hand stay unticked until edited; the rows of the open page tick themselves (D10).
  const [untickedByHand, setUntickedByHand] = useState<ReadonlySet<string>>(new Set());
  const [pageIds, setPageIds] = useState<ReadonlySet<string> | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [preview, setPreview] = useState<{ counts: ImportCounts; ready: string[] } | null>(null);
  const [lastDone, setLastDone] = useState<ImportCounts | null>(null);
  // Ticked rows the server checked and none can be imported: said in the bar, no confirmation to open.
  const [nothingToImport, setNothingToImport] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  // The rows of the last read: a new read compares against what the table had pre-filled.
  const lastRows = useRef<ImportViewRow[]>([]);
  // The dates being read; null until the person picks some (the server then reads today and the next 30 days).
  const range = useRef<{ from: string; to: string } | null>(focus ? { from: focus.day, to: focus.day } : null);
  // Opened from one event of the agenda (#225): only that row ticks itself, until the person reads again or picks
  // other dates.
  const [focusId, setFocusId] = useState<string | null>(focus?.eventId ?? null);
  // The service list above the rows (owner, 30-nov): it fills every row with no service, also rows read later.
  const [defaultService, setDefaultServiceState] = useState("");
  const defaultRef = useRef("");
  // The business's dial code, from its zone: the first code of every phone field.
  const dialRef = useRef(DEFAULT_DIAL_CODE);
  const [requestedRange, setRequestedRange] = useState<{ from: string; to: string } | null>(range.current);

  /** Reads the calendar again; with new dates, reads those from now on. */
  const load = useCallback(async (dates?: { from: string; to: string }) => {
    if (dates) {
      range.current = dates;
      setRequestedRange(dates);
    }
    setLoading(true);
    setLoadError(null);
    try {
      const query = range.current ? `?${new URLSearchParams(range.current).toString()}` : "";
      const res = await fetch(`/api/admin/import/events${query}`, { cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof body?.error === "string" ? body.error : "internal_error");
      const rows = (body as ImportData).rows;
      const previousRows = lastRows.current;
      lastRows.current = rows;
      // A business with one service: the list above comes already chosen.
      const services = (body as ImportData).services;
      if (!defaultRef.current && services.length === 1) {
        defaultRef.current = services[0].id;
        setDefaultServiceState(services[0].id);
      }
      dialRef.current = defaultDialCodeForZone((body as ImportData).timeZone);
      setData(body as ImportData);
      // Reading again keeps only what the person changed; only "changed" and the ticks are cleared.
      setEdits((current) =>
        applyDefaultService(
          editsAfterReload(current, previousRows, rows, (row) => freshEdit(row, defaultRef.current, dialRef.current)),
          "",
          defaultRef.current
        )
      );
      setAnswers((current) => answersAfterReload(current, rows));
      setSelected(new Set());
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "internal_error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const serviceIds = useMemo(() => new Set((data?.services ?? []).map((s) => s.id)), [data]);

  const stateOf = useCallback(
    (row: ImportViewRow): RowStateResult =>
      rowState(
        row,
        checkedEdits(edits[row.eventId] ?? freshEdit(row, defaultRef.current, dialRef.current)),
        answers[row.eventId],
        serviceIds,
        data?.minorsPolicy
      ),
    [edits, answers, serviceIds, data?.minorsPolicy]
  );

  const setEdit = useCallback((eventId: string, field: keyof EditableRow, value: string | null) => {
    setEdits((current) => ({ ...current, [eventId]: { ...current[eventId], [field]: value } }));
    // Editing a row forgets that it was unticked by hand: once ready again, it ticks itself (#219, D3).
    setUntickedByHand((current) => forgetUntick(current, eventId));
  }, []);

  // A row that stops being complete is untucked, so only complete rows are ever sent.
  useEffect(() => {
    if (!data) return;
    const byId = new Map(data.rows.map((row) => [row.eventId, row]));
    const keep = Array.from(selected).filter((id) => {
      const row = byId.get(id);
      return row ? stateOf(row).canTick : false;
    });
    if (keep.length !== selected.size) setSelected(new Set(keep));
  }, [data, selected, stateOf]);

  // A visit to come that is ready and on the open page ticks itself (#219, D3, D8 and D10), unless it was unticked by
  // hand. Not while the summary is being checked or saved: the rows sent are the ones ticked when Import was pressed.
  useEffect(() => {
    if (!data || !pageIds || phase !== "idle") return;
    const rows = data.rows.map((row) => ({
      eventId: row.eventId,
      isPast: row.isPast,
      state: stateOf(row).state,
      onPage: pageIds.has(row.eventId),
    }));
    setSelected((current) => withAutoTicks(current, rows, untickedByHand, focusId));
  }, [data, pageIds, phase, stateOf, untickedByHand, focusId]);

  const toggle = useCallback((eventId: string, on: boolean) => {
    setUntickedByHand((current) => rememberToggle(current, eventId, on));
    setSelected((current) => {
      const next = new Set(current);
      if (on) next.add(eventId);
      else next.delete(eventId);
      return next;
    });
  }, []);

  const tickAll = useCallback((eventIds: readonly string[]) => {
    setUntickedByHand((current) => eventIds.reduce((acc, id) => rememberToggle(acc, id, true), current));
    setSelected((current) => new Set([...Array.from(current), ...eventIds]));
  }, []);

  /**
   * The rows of the page the person has open: only they tick themselves (#219, D10). The same ids keep the stored set,
   * so handing the page again on every render does not render the screen again.
   */
  const showPage = useCallback(
    (ids: ReadonlySet<string>) => setPageIds((current) => (current && sameIds(current, ids) ? current : ids)),
    []
  );

  /** Nothing hidden is imported: a ticked row that a filter hides is untucked. */
  const keepOnly = useCallback((visibleIds: ReadonlySet<string>) => {
    setSelected((current) => {
      const next = Array.from(current).filter((id) => visibleIds.has(id));
      return next.length === current.size ? current : new Set(next);
    });
  }, []);

  /** The service list above the rows: fills the rows with no service and follows its own earlier choice. */
  const setDefaultService = useCallback((next: string) => {
    const previous = defaultRef.current;
    defaultRef.current = next;
    setDefaultServiceState(next);
    setEdits((current) => applyDefaultService(current, previous, next));
  }, []);

  // Rows that can receive a copied name and phone: only the ones that can still be imported.
  const fillRows: FillRow[] = useMemo(
    () =>
      (data?.rows ?? []).map((row) => {
        const state = stateOf(row).state;
        return {
          eventId: row.eventId,
          title: row.title,
          prefill: { name: row.prefill.name, phone: row.prefill.phone },
          copyable: state !== "already" && state !== "imported" && state !== "all_day",
        };
      }),
    [data, stateOf]
  );

  /** How many other rows with the same title a copy from this row would fill. */
  const copyCountOf = useCallback((eventId: string) => copyTargets(eventId, fillRows, edits).length, [fillRows, edits]);

  /** Puts this row's name and phone in the other rows with the same title, never over what was typed there. */
  const copyToSameTitle = useCallback(
    (eventId: string) => setEdits((current) => copyFromRow(eventId, fillRows, current)),
    [fillRows]
  );

  const requestRows = useCallback(
    (ids: readonly string[]) => {
      const byId = new Map((data?.rows ?? []).map((row) => [row.eventId, row]));
      return ids.flatMap((id) => {
        const row = byId.get(id);
        const edit = edits[id];
        if (!row || !edit) return [];
        return [
          {
            eventId: id,
            seen: { updated: row.updated, start: row.start, end: row.end },
            name: edit.name,
            phone: edit.phone,
            productId: edit.productId,
            status: row.isPast ? edit.status ?? null : null,
            age: edit.age || null,
            email: edit.email || null,
            companionName: edit.companion || null,
          },
        ];
      });
    },
    [data, edits]
  );

  const remember = useCallback(
    (results: readonly RowResult[]) => {
      setAnswers((current) => ({
        ...current,
        ...Object.fromEntries(
          results.map((r) => [
            r.eventId,
            {
              outcome: r.outcome,
              problems: r.problems,
              warnings: r.warnings,
              storedName: r.storedName,
              ...(edits[r.eventId] ? checkedEdits(edits[r.eventId]) : {}),
            },
          ])
        ),
      }));
    },
    [edits]
  );

  /** Step 1: the server checks the ticked rows and counts; nothing is saved. */
  const startImport = useCallback(async () => {
    setActionError(null);
    setLastDone(null);
    setNothingToImport(null);
    setPhase("checking");
    try {
      const ids = Array.from(selected);
      // One part after the other, like the import: parts at once would read the calendar in a burst.
      const parts: { rows: RowResult[]; counts: ImportCounts }[] = [];
      for (const rows of chunks(requestRows(ids), IMPORT_BATCH_MAX)) parts.push(await postBatch("preview", rows));
      const results = parts.flatMap((p) => p.rows);
      // Every answer is kept, also the ready ones: their warnings (a phone already saved under another name) stay
      // on the row after the summary.
      remember(results);
      const counts = parts.reduce((sum, p) => addCounts(sum, p.counts), EMPTY_COUNTS);
      if (previewNextStep(counts) === "nothing") {
        setNothingToImport(counts.returned);
        setSelected(new Set());
        setPhase("idle");
        return;
      }
      setPreview({ counts, ready: results.filter((r) => r.outcome === "ready").map((r) => r.eventId) });
      setPhase("confirm");
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "internal_error");
      setPhase("idle");
    }
  }, [selected, requestRows, remember]);

  /** Step 2: save, one part after the other; each part's answers show as soon as it ends. */
  const confirmImport = useCallback(async () => {
    if (!preview) return;
    setPhase("importing");
    let done = EMPTY_COUNTS;
    try {
      for (const rows of chunks(requestRows(preview.ready), IMPORT_BATCH_MAX)) {
        const part = await postBatch("import", rows);
        remember(part.rows);
        done = addCounts(done, part.counts);
      }
      setLastDone({ ...done, returned: done.returned + preview.counts.returned });
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "internal_error");
    } finally {
      setSelected(new Set());
      setPreview(null);
      setPhase("idle");
    }
  }, [preview, requestRows, remember]);

  const cancelImport = useCallback(() => {
    setPreview(null);
    setPhase("idle");
  }, []);

  /** Rows with something typed that was not imported: leaving the screen (or these dates) loses it. */
  const editedRowIds = useMemo(() => {
    if (!data) return new Set<string>();
    return new Set(
      data.rows
        .filter((row) => {
          const edit = edits[row.eventId];
          if (!edit || answers[row.eventId]?.outcome === "created") return false;
          // A service put by the list above is not something typed in the row.
          const chosenService = edit.productId !== "" && edit.productId !== defaultService;
          return edit.name !== row.prefill.name || edit.phone !== row.prefill.phone || chosenService || edit.age !== "" || edit.email !== "" || edit.companion !== "";
        })
        .map((row) => row.eventId)
    );
  }, [data, edits, answers, defaultService]);
  const hasUnsavedEdits = editedRowIds.size > 0;

  return {
    data,
    loading,
    loadError,
    reload: () => {
      setFocusId(null);
      return load();
    },
    loadRange: (dates: { from: string; to: string }) => {
      setFocusId(null);
      return load(dates);
    },
    /** The event the screen was opened on from the agenda (#225), until another read. */
    focusId,
    editedRowIds,
    answers,
    /** The dates last asked for (null: the default, today and the next 30 days). */
    requestedRange,
    edits,
    setEdit,
    stateOf,
    selected,
    toggle,
    tickAll,
    keepOnly,
    showPage,
    defaultService,
    setDefaultService,
    copyCountOf,
    copyToSameTitle,
    phase,
    preview,
    lastDone,
    nothingToImport,
    actionError,
    startImport,
    confirmImport,
    cancelImport,
    hasUnsavedEdits,
  };
}
