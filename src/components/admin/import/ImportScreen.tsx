"use client";
// src/components/admin/import/ImportScreen.tsx
// Ticket #201: "Import from your calendar". Reads the business's main calendar (100 days back and ahead), lets the
// person complete each row and tick the complete ones, shows a summary before saving, and imports in parts.
// Nothing is written to the calendar and no message is sent. What is typed is lost on leaving without importing.
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CalendarArrowDown, ChevronLeft, ChevronRight, Loader2, RefreshCw } from "lucide-react";
import ConfirmModal from "@/components/shared/ConfirmModal";
import { useTranslation } from "@/i18n";
import { translateApiError } from "@/i18n/validation";
import { samePhoneOtherName } from "@/lib/import-rows";
import { patientKeyOf } from "@/lib/patient-key";
import { fill } from "@/lib/utils";
import ImportFilters, { colorKey, type FilterState } from "./ImportFilters";
import ImportRows, { FOCUS_ROW_ID, type ListRow } from "./ImportRows";
import { filtersShowing, focusPage, parseImportFocus } from "@/lib/import-focus";
import ImportRangePicker, { type DayRange } from "./ImportRangePicker";
import { resolveImportRange } from "@/lib/import-range";
import { useBusinessTimeZone } from "@/components/shared/BusinessTimeZone";
import { useImportTable } from "./useImportTable";
import { FIELD_TEXT, TOUCH_TARGET, TOUCH_WIDTH } from "./touch";

/** Rows per page when the screen opens, and the choices the person has (arch, 30-nov: rows are tall). */
const DEFAULT_PAGE_SIZE = 20;
const PAGE_SIZE_OPTIONS = [10, 20, 50] as const;

/** One text for 1 and another for every other number: "Importar 1 cita" and "Importar 3 citas". */
function countText(count: number, one: string, other: string): string {
  return count === 1 ? one : fill(other, { count });
}

interface Props {
  /** From the address, as typed: checked by parseImportFocus before any use (#225). */
  readonly focusDay?: string | null;
  readonly focusEvent?: string | null;
}

export default function ImportScreen({ focusDay = null, focusEvent = null }: Props) {
  const { t, lang } = useTranslation();
  const ti = t.importCalendar;
  const locale = lang === "en" ? "en-US" : "es-MX";
  // The business zone from the layout: the date picker works even before the first read answers.
  const zone = useBusinessTimeZone();
  // Opened from one event of the agenda (#225): that day, that row. Bad values open the screen as always.
  const [focus] = useState(() => parseImportFocus(focusDay, focusEvent, new Date(), zone));
  const table = useImportTable(focus);
  const { data } = table;
  const [filters, setFilters] = useState<FilterState>({ showAllDay: false, showSeries: false, onlyPending: true, onlyColors: new Set() });
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const [leaving, setLeaving] = useState(false);
  // Dates the person picked while rows outside them had something typed: asked before reading them.
  const [pendingRange, setPendingRange] = useState<{ range: DayRange; lost: number } | null>(null);
  const router = useRouter();

  // What is typed lives only in this screen: warn before the tab closes or reloads.
  useEffect(() => {
    if (!table.hasUnsavedEdits) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [table.hasUnsavedEdits]);

  // Only what the rows are built from: `table` is a new object on every render and rebuilt every list below each time.
  const { edits, answers, stateOf } = table;
  const allRows: ListRow[] = useMemo(() => {
    if (!data) return [];
    const samePhone = samePhoneOtherName(
      data.rows.map((row) => ({ eventId: row.eventId, phoneKey: patientKeyOf(edits[row.eventId]?.phone), name: edits[row.eventId]?.name ?? "" }))
    );
    return data.rows.map((row) => {
      const state = stateOf(row);
      // The server's warning holds while the phone and name it was checked with are still the ones on the row.
      const answer = answers[row.eventId];
      const edit = edits[row.eventId];
      const stillSame = answer && edit && answer.phone === edit.phone && answer.name === edit.name;
      const storedName = stillSame && answer.warnings?.includes("known_other_name") ? answer.storedName ?? null : null;
      return { row, edit, state: state.state, canTick: state.canTick, problems: state.problems, samePhone: samePhone.has(row.eventId), storedName };
    });
  }, [data, edits, answers, stateOf]);

  // Every filter but the color one: what the color counts are taken from, so "Flamenco (3)" shows 3 rows.
  const passesOtherFilters = useMemo(
    () =>
      allRows.filter(({ row, state }) => {
        if (row.hidden === "all_day" && !filters.showAllDay) return false;
        if (row.hidden === "series" && !filters.showSeries) return false;
        return !(filters.onlyPending && (state === "already" || state === "imported"));
      }),
    [allRows, filters]
  );
  // Rows already in Citas that the shape filters let through: the number on "Mostrar las que ya están en Citas".
  const alreadyCount = useMemo(
    () =>
      allRows.filter(
        ({ row, state }) =>
          (state === "already" || state === "imported") &&
          !(row.hidden === "all_day" && !filters.showAllDay) &&
          !(row.hidden === "series" && !filters.showSeries)
      ).length,
    [allRows, filters]
  );
  const colorCounts = useMemo(() => {
    const counts = new Map<string, number>();
    passesOtherFilters.forEach(({ row }) => counts.set(colorKey(row.colorId), (counts.get(colorKey(row.colorId)) ?? 0) + 1));
    return counts;
  }, [passesOtherFilters]);
  const visible = useMemo(
    () =>
      filters.onlyColors.size === 0
        ? passesOtherFilters
        : passesOtherFilters.filter(({ row }) => filters.onlyColors.has(colorKey(row.colorId))),
    [passesOtherFilters, filters]
  );

  // Nothing hidden is imported (plan 6.4): a filter that hides a ticked row untucks it.
  const { keepOnly } = table;
  useEffect(() => {
    keepOnly(new Set(visible.map((r) => r.row.eventId)));
  }, [visible, keepOnly]);

  const pages = Math.max(1, Math.ceil(visible.length / pageSize));
  const current = Math.min(page, pages - 1);
  const pageRows = useMemo(() => visible.slice(current * pageSize, (current + 1) * pageSize), [visible, current, pageSize]);
  // #225: the event opened from the agenda is shown even when a filter would hide it (a series without phone, a row
  // already in Citas), then its page opens and the row comes into view, once.
  const { focusId } = table;
  const focusRow = focusId ? allRows.find(({ row }) => row.eventId === focusId) : undefined;
  // Once: after that the filters are the person's again (an edit rebuilds the rows, an import changes the row's state).
  const filteredToFocus = useRef(false);
  useEffect(() => {
    if (!focusRow || filteredToFocus.current) return;
    filteredToFocus.current = true;
    setFilters((current) => filtersShowing(current, focusRow.row, focusRow.state === "already" || focusRow.state === "imported"));
  }, [focusRow]);
  const pagedToFocus = useRef(false);
  useEffect(() => {
    if (!focusId || pagedToFocus.current) return;
    const target = focusPage(visible.map((r) => r.row.eventId), focusId, pageSize);
    if (target === null) return;
    pagedToFocus.current = true;
    setPage(target);
    window.setTimeout(() => document.getElementById(FOCUS_ROW_ID)?.scrollIntoView({ block: "center" }), 0);
  }, [focusId, visible, pageSize]);
  const focusMissing = Boolean(focusId && data && !table.loading && !table.loadError && !focusRow);

  // Only the rows of the open page tick themselves (#219, D10): a row of another page has not been seen.
  const { showPage } = table;
  useEffect(() => {
    showPage(new Set(pageRows.map((r) => r.row.eventId)));
  }, [pageRows, showPage]);
  const busy = table.phase !== "idle";
  const tickedCount = table.selected.size;

  const header = (
    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
      <div className="min-w-0">
        <Link
          href="/admin/citas"
          onClick={(e) => {
            // beforeunload does not fire on a move inside the app: ask here before losing what was typed.
            if (!table.hasUnsavedEdits) return;
            e.preventDefault();
            setLeaving(true);
          }}
          className={`inline-flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-primary ${TOUCH_TARGET}`}
        >
          <ArrowLeft size={16} aria-hidden="true" />
          {ti.back}
        </Link>
        <h1 className="mt-2 text-2xl font-semibold text-gray-900 dark:text-white flex items-center gap-2.5">
          <CalendarArrowDown className="text-primary" size={26} aria-hidden="true" />
          {ti.title}
        </h1>
        <p className="text-gray-500 dark:text-gray-400 text-sm mt-1 max-w-3xl">{ti.subtitle}</p>
        <p className="text-gray-700 dark:text-gray-200 text-sm mt-2 max-w-3xl">{ti.howTo}</p>
      </div>
      <button
        type="button"
        onClick={() => void table.reload()}
        disabled={busy || table.loading}
        aria-label={ti.reload}
        title={ti.reload}
        className={`btn-secondary inline-flex items-center justify-center gap-2 self-start sm:self-auto shrink-0 px-3 ${TOUCH_TARGET} ${TOUCH_WIDTH}`}
      >
        <RefreshCw size={16} aria-hidden="true" />
        {/* The "changed" state points to this button by its name: show it from tablet up. */}
        <span className="hidden md:inline">{ti.reload}</span>
      </button>
    </div>
  );

  const leaveModal = leaving ? (
    <ConfirmModal
      title={ti.leaveTitle}
      message={ti.leaveWarning}
      confirmLabel={ti.leaveConfirm}
      variant="danger"
      onConfirm={() => router.push("/admin/citas")}
      onCancel={() => setLeaving(false)}
    />
  ) : null;

  const readRange = (range: DayRange) => {
    setPendingRange(null);
    setPage(0);
    void table.loadRange(range);
  };
  /** New dates: what was typed in rows that stay is kept; if something typed would fall outside, ask first. */
  const pickRange = (range: DayRange) => {
    const next = resolveImportRange({ ...range, now: new Date(), zone });
    if (!next.ok) return;
    if (!data) return readRange(range);
    const [min, max] = [Date.parse(next.timeMin), Date.parse(next.timeMax)];
    const lost = data.rows.filter((row) => {
      const start = Date.parse(row.start);
      return table.editedRowIds.has(row.eventId) && (start < min || start >= max);
    }).length;
    if (lost > 0) setPendingRange({ range, lost });
    else readRange(range);
  };
  // The dates on screen: the last ones read, else the last ones asked for, else the default (also while loading or
  // after a failed read, so another span can always be chosen).
  const shownRange: DayRange =
    data && !table.loadError
      ? { from: data.window.fromDay, to: data.window.toDay }
      : table.requestedRange ?? (() => {
          const fallback = resolveImportRange({ now: new Date(), zone });
          return fallback.ok ? { from: fallback.fromDay, to: fallback.toDay } : { from: "", to: "" };
        })();
  const picker = <ImportRangePicker current={shownRange} zone={data?.timeZone ?? zone} disabled={busy || table.loading} onPick={pickRange} />;

  if (table.loading) {
    return (
      <div className="space-y-6">
        {header}
        {picker}
        <p className="flex items-center gap-2 text-gray-500 dark:text-gray-400">
          <Loader2 size={18} className="animate-spin" aria-hidden="true" />
          {ti.loading}
        </p>
      </div>
    );
  }

  if (table.loadError || !data) {
    return (
      <div className="space-y-6">
        {header}
        {picker}
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {translateApiError(t, table.loadError ?? "internal_error")}
        </p>
      </div>
    );
  }

  // Calendar days as the person picked them: formatted at midday of that day, so no zone can move them.
  const dayFmt = new Intl.DateTimeFormat(locale, { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });
  const formatDay = (day: string) => {
    const [y, m, d] = day.split("-").map(Number);
    return dayFmt.format(new Date(Date.UTC(y, m - 1, d, 12)));
  };

  const readyOnPage = pageRows.filter((r) => r.canTick).map((r) => r.row.eventId);
  // Rows per page: in the bottom bar from sm; above the list on a narrow screen, so the bar keeps two lines (#207).
  const pageSizeControl = (
    <label className="inline-flex items-center gap-2 text-sm text-gray-700 dark:text-gray-200">
      <span>{ti.rowsPerPage}</span>
      <select
        className={`input w-auto ${FIELD_TEXT}`}
        value={pageSize}
        onChange={(e) => {
          setPageSize(Number(e.target.value));
          setPage(0);
        }}
      >
        {PAGE_SIZE_OPTIONS.map((size) => (
          <option key={size} value={size}>
            {size}
          </option>
        ))}
      </select>
    </label>
  );
  // Where the person is in the list: said above the table, and again in the bar that stays at the bottom.
  const firstShown = current * pageSize + 1;
  const lastShown = Math.min(visible.length, (current + 1) * pageSize);
  const rangeText =
    visible.length === 1 ? ti.showingOne : fill(ti.showingRange, { from: firstShown, to: lastShown, total: visible.length });
  // What the shape filters keep out of sight right now, said once above the filters.
  const hiddenByShape = allRows.filter(
    ({ row }) => (row.hidden === "all_day" && !filters.showAllDay) || (row.hidden === "series" && !filters.showSeries)
  ).length;
  const summary = table.preview?.counts;
  // #219: a visit to come among the ones that enter makes the summary say they enter waiting for confirmation.
  const readyIds = new Set(table.preview?.ready ?? []);
  const anyUpcoming = (table.data?.rows ?? []).some((row) => readyIds.has(row.eventId) && !row.isPast);
  const summaryText = summary
    ? [
        countText(summary.visits, ti.summaryVisitsOne, ti.summaryVisitsOther),
        summary.newPatients > 0 ? countText(summary.newPatients, ti.summaryNewOne, ti.summaryNewOther) : null,
        summary.warnings > 0 ? countText(summary.warnings, ti.summaryWarningsOne, ti.summaryWarningsOther) : null,
        summary.returned > 0 ? countText(summary.returned, ti.summaryReturnedOne, ti.summaryReturnedOther) : null,
        summary.visits > 0 ? ti.summaryCalm : null,
        summary.visits > 0 && anyUpcoming ? ti.summaryPending : null,
        summary.visits > 0 ? ti.summaryAfter : null,
      ]
        .filter((sentence): sentence is string => sentence !== null)
        .join(" ")
    : "";
  const done = table.lastDone;
  const doneText = done
    ? [
        done.visits > 0 ? countText(done.visits, ti.doneOne, ti.doneOther) : null,
        done.returned > 0 ? countText(done.returned, ti.doneReturnedOne, ti.doneReturnedOther) : null,
      ]
        .filter((sentence): sentence is string => sentence !== null)
        .join(" ")
    : "";
  return (
    <div className="space-y-6">
      {header}

      {picker}
      <p className="text-sm text-gray-700 dark:text-gray-200">
        {fill(ti.windowLine, { from: formatDay(data.window.fromDay), to: formatDay(data.window.toDay), count: data.rows.length })}
      </p>
      {data.truncated && <p className="text-sm text-gray-700 dark:text-gray-200">{ti.truncated}</p>}
      {focusMissing && (
        <p role="status" className="text-sm text-gray-700 dark:text-gray-200">
          {ti.focusMissing}
        </p>
      )}

      {data.rows.length === 0 ? (
        <p className="card p-6 text-gray-500 dark:text-gray-400">{ti.empty}</p>
      ) : (
        <>
          {hiddenByShape > 0 && (
            <p className="text-sm text-gray-700 dark:text-gray-200">{countText(hiddenByShape, ti.hiddenNoteOne, ti.hiddenNoteOther)}</p>
          )}
          <ImportFilters data={data} filters={filters} colorCounts={colorCounts} alreadyCount={alreadyCount} onChange={(next) => { setFilters(next); setPage(0); }} />

          <div className="card p-4 space-y-2">
            {/* The calendar does not say which service each visit is: one list fills them all (owner, 30-nov). */}
            <label htmlFor="import-default-service" className="block text-sm font-medium text-gray-700 dark:text-gray-200">
              {ti.serviceTitle}
            </label>
            <p className="text-sm text-gray-500 dark:text-gray-400 max-w-2xl">{ti.serviceHelp}</p>
            <select
              id="import-default-service"
              className={`input max-w-sm truncate ${FIELD_TEXT}`}
              title={data.services.find((s) => s.id === table.defaultService)?.name ?? ti.chooseService}
              value={table.defaultService}
              onChange={(e) => table.setDefaultService(e.target.value)}
              disabled={busy}
            >
              <option value="">{ti.chooseService}</option>
              {data.services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          {table.hasUnsavedEdits && <p className="text-sm text-gray-500 dark:text-gray-400">{ti.unsavedNote}</p>}

          {visible.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <p className="text-sm text-gray-700 dark:text-gray-200">{rangeText}</p>
              <div className="sm:hidden">{pageSizeControl}</div>
              <button
                type="button"
                className={`btn-secondary ${TOUCH_TARGET}`}
                disabled={busy || readyOnPage.length === 0}
                onClick={() => table.tickAll(readyOnPage)}
              >
                {ti.selectReady}
              </button>
            </div>
          )}
          {visible.length === 0 ? (
            <p className="card p-6 text-gray-500 dark:text-gray-400">{ti.noneShown}</p>
          ) : (
            <ImportRows
              data={data}
              rows={pageRows}
              selected={table.selected}
              locale={locale}
              disabled={busy}
              onToggle={table.toggle}
              onEdit={table.setEdit}
              copyCountOf={table.copyCountOf}
              onCopy={table.copyToSameTitle}
              focusId={focusId}
            />
          )}

          {visible.length > 0 && (
            // Stays at the bottom of the screen while scrolling: where the person is, the pages and the main action.
            // On a narrow screen it is two lines: the pages, then Import full width; it clears the phone's bottom edge.
            <div className="sticky bottom-0 z-10 -mx-4 md:-mx-6 px-4 md:px-6 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-white dark:bg-gray-950 border-t border-gray-200 dark:border-gray-800 space-y-2">
              {doneText && (
                <p role="status" className="text-sm text-gray-900 dark:text-white">
                  {doneText}
                </p>
              )}
              {table.nothingToImport !== null && (
                <p role="status" className="text-sm text-gray-900 dark:text-white">
                  {countText(table.nothingToImport, ti.nothingOne, ti.nothingOther)}
                </p>
              )}
              {table.actionError && (
                <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                  {translateApiError(t, table.actionError)}
                </p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <nav
                  aria-label={ti.pagination}
                  className="flex w-full items-center justify-between gap-2 text-sm text-gray-700 dark:text-gray-200 sm:w-auto sm:flex-wrap sm:justify-start"
                >
                  <span className="mr-2 hidden sm:inline">{rangeText}</span>
                  <button
                    type="button"
                    className={`btn-secondary inline-flex items-center justify-center px-3 ${TOUCH_TARGET} ${TOUCH_WIDTH}`}
                    disabled={current === 0}
                    onClick={() => setPage(current - 1)}
                    aria-label={ti.prevPage}
                  >
                    <ChevronLeft size={16} aria-hidden="true" />
                  </button>
                  <span>{fill(ti.pageOf, { page: current + 1, pages })}</span>
                  <button
                    type="button"
                    className={`btn-secondary inline-flex items-center justify-center px-3 ${TOUCH_TARGET} ${TOUCH_WIDTH}`}
                    disabled={current >= pages - 1}
                    onClick={() => setPage(current + 1)}
                    aria-label={ti.nextPage}
                  >
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                  <div className="ml-2 hidden sm:block">{pageSizeControl}</div>
                </nav>
                <button
                  type="button"
                  className={`btn-primary inline-flex w-full items-center justify-center gap-2 shrink-0 sm:w-auto ${TOUCH_TARGET}`}
                  disabled={busy || tickedCount === 0}
                  onClick={() => void table.startImport()}
                >
                  {table.phase === "checking" || table.phase === "importing" ? (
                    <Loader2 size={18} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <CalendarArrowDown size={18} aria-hidden="true" />
                  )}
                  {table.phase === "checking"
                    ? ti.checking
                    : table.phase === "importing"
                      ? ti.importing
                      : countText(tickedCount, ti.importButtonOne, ti.importButtonOther)}
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {leaveModal}
      {pendingRange && (
        <ConfirmModal
          title={ti.rangeLeaveTitle}
          message={countText(pendingRange.lost, ti.rangeLeaveOne, ti.rangeLeaveOther)}
          confirmLabel={ti.rangeLeaveConfirm}
          variant="danger"
          onConfirm={() => readRange(pendingRange.range)}
          onCancel={() => setPendingRange(null)}
        />
      )}
      {table.phase === "confirm" && table.preview && (
        <ConfirmModal
          title={ti.summaryTitle}
          message={summaryText}
          confirmLabel={ti.summaryConfirm}
          onConfirm={() => void table.confirmImport()}
          onCancel={table.cancelImport}
        />
      )}
    </div>
  );
}
