"use client";
// src/components/admin/import/ImportRows.tsx
// Ticket #201: one entry per calendar event, in two lines (owner, 30-nov: "dos líneas por renglón"). Line 1: the
// box, the event's date, time and length, what the calendar says, the row's status and its warnings. Line 2: the
// fields to complete, each with its visible label above and its problem below. Date, time and length come from the
// event and are never edited. Every status has an icon and a word; color is never the only signal. The event's own
// calendar color shows with its name, as information only.
import { AlertTriangle, Check, CheckCircle2, Clock, Copy, RotateCcw, XCircle } from "lucide-react";
import { useTranslation } from "@/i18n";
import { fill } from "@/lib/utils";
import type { RowProblem } from "@/lib/import-rows";
import { whenShape, type RowState } from "@/lib/import-row-state";
import type { ImportViewRow } from "@/lib/import-view";
import { EventColorDot } from "./EventColor";
import { joinPhone, phoneParts } from "@/lib/import-phone";
import { PHONE_COUNTRIES } from "@/lib/phone";
import { MAX_COMPANION_NAME, isMinor, panelMinorsNotice } from "@/lib/minors-policy";
import { typedSafeAge } from "@/lib/age-account";
import { useBusinessTimeZone } from "@/components/shared/BusinessTimeZone";
import type { EditableRow, ImportData } from "./useImportTable";
import { FIELD_TEXT, TOUCH_HIT, TOUCH_TARGET } from "./touch";

export interface ListRow {
  readonly row: ImportViewRow;
  readonly edit: EditableRow;
  readonly state: RowState;
  readonly canTick: boolean;
  readonly problems: RowProblem[];
  readonly samePhone: boolean;
  /** The name already saved in Citas for this phone, when the server found it differs (null: no such warning). */
  readonly storedName: string | null;
}

interface Props {
  readonly data: ImportData;
  readonly rows: readonly ListRow[];
  readonly selected: ReadonlySet<string>;
  readonly locale: string;
  readonly disabled: boolean;
  readonly onToggle: (eventId: string, on: boolean) => void;
  readonly onEdit: (eventId: string, field: keyof EditableRow, value: string | null) => void;
  /** Other rows with the same title that a copy of this row's name and phone would fill. */
  readonly copyCountOf: (eventId: string) => number;
  readonly onCopy: (eventId: string) => void;
  /** The event opened from the agenda (#225): marked with a ring and brought into view. */
  readonly focusId?: string | null;
}

// "Ready" is a plain check (#219, D5): a circle read as an option to pick, next to the real tick box. Imported and
// already-there keep the check in a circle, so they read apart from "ready".
const STATE_ICON: Record<RowState, typeof Check> = {
  ready: Check,
  incomplete: AlertTriangle,
  already: CheckCircle2,
  imported: CheckCircle2,
  changed: RotateCcw,
  failed: XCircle,
  all_day: Clock,
};

/** Label above, field, problem below: the same shape for every field of line 2. */
function Field({
  id,
  label,
  optional,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  /** Shown lighter after the label, on the same line: "(opcional)". */
  optional?: string;
  error: string | null;
  hint?: string | null;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      {/* One line for every label, so all the fields of the row start at the same height. */}
      <label htmlFor={id} className="block truncate text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">
        {label}
        {optional && <span className="font-normal text-gray-600 dark:text-gray-400"> {optional}</span>}
      </label>
      {children}
      {error ? (
        <p id={`${id}-msg`} className="mt-1 text-xs text-red-700 dark:text-red-400">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-msg`} className="mt-1 text-xs text-gray-600 dark:text-gray-300">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** Share of the event's color in the row's background: a faint wash that keeps text and fields readable. */
// Light-mode texts in the row are one step darker (gray-600, red-700) so they keep 4.5:1 on every tint.
const ROW_TINT_PERCENT = 10;

/**
 * The whole row washed with the same color as its dot (owner, 30-nov), to tell the kinds of visits apart at a glance:
 * an event's own color, or its calendar's color when it has none (the owner chose to wash both). The color is data
 * read from the calendar (validated on the server), not a style of the app.
 */
function rowTint(hex: string | null): React.CSSProperties | undefined {
  return hex ? { backgroundColor: `color-mix(in srgb, ${hex} ${ROW_TINT_PERCENT}%, transparent)` } : undefined;
}

/** The marked row's element id, so the screen can bring it into view (#225). */
export const FOCUS_ROW_ID = "import-focus-row";

export default function ImportRows({ data, rows, selected, locale, disabled, onToggle, onEdit, copyCountOf, onCopy, focusId = null }: Props) {
  const { t } = useTranslation();
  const zone = useBusinessTimeZone();
  const ti = t.importCalendar;
  const dateFmt = new Intl.DateTimeFormat(locale, { timeZone: data.timeZone, weekday: "short", day: "numeric", month: "short" });
  const timeFmt = new Intl.DateTimeFormat(locale, { timeZone: data.timeZone, hour: "numeric", minute: "2-digit" });
  const stateLabel: Record<RowState, string> = {
    ready: ti.stateReady,
    incomplete: ti.stateIncomplete,
    already: ti.stateAlready,
    imported: ti.stateImported,
    changed: ti.stateChanged,
    failed: ti.stateFailed,
    all_day: ti.stateAllDay,
  };
  // The hex of each color this calendar uses, as the server read it (validated there).
  const hexOf = new Map(data.colors.map((c) => [c.colorId ?? "", c.hex]));
  // A long service name (businesses write 40 or 50 characters) stays on one line; the full name is in the tooltip.
  const serviceName = (id: string) => data.services.find((s) => s.id === id)?.name;
  const problemText = (problems: readonly RowProblem[], field: RowProblem["field"]) => {
    const code = problems.find((p) => p.field === field)?.code;
    return code ? ti.problems[code] : null;
  };

  return (
    <ul className="card overflow-hidden divide-y divide-gray-200 dark:divide-gray-800">
      {rows.map(({ row, edit, state, canTick, problems, samePhone, storedName }) => {
        const Icon = STATE_ICON[state];
        const editable = !disabled && row.importable && state !== "already" && state !== "imported";
        const base = `imp-${row.eventId}`;
        const start = new Date(row.start);
        const shape = whenShape(row);
        const when =
          shape === "timed"
            ? `${dateFmt.format(start)} · ${timeFmt.format(start)} · ${fill(ti.minutes, { n: row.durationMinutes })}`
            : `${dateFmt.format(start)} · ${shape === "all_day" ? ti.allDayLabel : ti.stateAllDay}`;
        // Minors policy (#177): a soft warning while typing; the row is imported anyway. Only a companion written as a
        // phrase ("su mamá") is a problem of its own cell, like any other field (owner, 8-dic).
        const policy = data.minorsPolicy ?? "ALLOWED";
        // The age or year typed (#247): the lowest age it can mean today.
        const age = typedSafeAge(edit.age, new Date(), zone);
        const minorsNotice = row.importable ? panelMinorsNotice({ policy, age, companionName: edit.companion }) : null;
        const asksCompanion = policy === "WITH_COMPANION" && isMinor(age);
        const warnings = [
          row.overlapApp ? ti.warnOverlapApp : null,
          row.overlapCalendar ? ti.warnOverlapCalendar : null,
          samePhone ? ti.warnSamePhone : null,
          storedName ? fill(ti.warnKnownOtherName, { name: storedName }) : null,
          minorsNotice ? ti.warnMinors[minorsNotice] : null,
        ].filter((w): w is string => w !== null);
        const errors = {
          name: problemText(problems, "name"),
          phone: problemText(problems, "phone"),
          service: problemText(problems, "productId"),
          age: problemText(problems, "age"),
          email: problemText(problems, "email"),
          companion: problemText(problems, "companionName"),
        };
        // Offered, never done on its own: the same person on other days of the calendar (owner, 30-nov).
        const copyCount = editable ? copyCountOf(row.eventId) : 0;
        // Dial code and local number on screen; the row keeps the full number, as the server receives it.
        const phone = phoneParts(edit.phone, edit.dial);
        const describedBy = (field: keyof typeof errors, extra = false) => (errors[field] || extra ? `${base}-${field}-msg` : undefined);
        return (
          <li
            key={row.eventId}
            id={row.eventId === focusId ? FOCUS_ROW_ID : undefined}
            aria-current={row.eventId === focusId ? "true" : undefined}
            className={`p-4 space-y-3 scroll-mt-24 ${row.eventId === focusId ? "ring-2 ring-inset ring-primary" : ""}`}
            style={rowTint(hexOf.get(row.colorId ?? "") ?? null)}
          >
            {/* Line 1: the event as the calendar has it, and where this row stands. On a narrow screen it stacks (#207):
                the box and the date (which may wrap), then the title and the status under the date, full width. From
                sm it is one line, as approved. */}
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2 sm:flex sm:flex-wrap sm:gap-x-4">
              <label className={`inline-flex shrink-0 cursor-pointer ${TOUCH_HIT}`}>
                <input
                  type="checkbox"
                  className="check-themed mt-0.5"
                  checked={selected.has(row.eventId)}
                  disabled={disabled || !canTick}
                  onChange={(e) => onToggle(row.eventId, e.target.checked)}
                  aria-label={fill(ti.selectRow, { name: edit.name || row.title || "-" })}
                />
              </label>
              <p className="flex items-center gap-2 font-medium text-gray-900 dark:text-white sm:inline-flex sm:whitespace-nowrap">
                <EventColorDot hex={hexOf.get(row.colorId ?? "") ?? null} />
                {when}
              </p>
              <div className="col-start-2 min-w-0 sm:flex-1">
                <p className="text-gray-700 dark:text-gray-200 break-words whitespace-pre-line">{row.title || "-"}</p>
                {row.notes && (
                  <details className="mt-1">
                    <summary className={`content-center text-xs text-gray-600 dark:text-gray-400 cursor-pointer ${TOUCH_TARGET}`}>
                      {ti.originalText}
                    </summary>
                    <p className="mt-1 text-xs text-gray-600 dark:text-gray-300 break-words whitespace-pre-line">{row.notes}</p>
                  </details>
                )}
              </div>
              <p className="col-start-2 inline-flex items-center gap-1 text-sm font-medium text-gray-700 dark:text-gray-200">
                <Icon size={16} aria-hidden="true" className={state === "ready" || state === "imported" ? "text-primary" : ""} />
                {stateLabel[state]}
              </p>
            </div>
            {warnings.length > 0 && (
              <ul className="space-y-1 pl-8 sm:pl-9">
                {warnings.map((warning) => (
                  <li key={warning} className="flex items-start gap-1 text-xs text-gray-700 dark:text-gray-200">
                    <AlertTriangle size={12} aria-hidden="true" className="mt-0.5 shrink-0" />
                    {warning}
                  </li>
                ))}
              </ul>
            )}

            {/* Line 2: what to complete, each field with its own label and its own problem. Phone is a dial code plus the
                local number, with room for a full number; name and email scroll inside when long. */}
            {row.importable && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.6fr)_minmax(14rem,1.6fr)_minmax(0,1.7fr)_minmax(7.5rem,1.1fr)_minmax(6.5rem,0.8fr)_minmax(0,1.4fr)] gap-3 sm:pl-9">
                <Field id={`${base}-name`} label={ti.colName} error={errors.name}>
                  <input
                    id={`${base}-name`}
                    className={`input ${FIELD_TEXT}`}
                    value={edit.name}
                    disabled={!editable}
                    aria-invalid={errors.name ? true : undefined}
                    aria-describedby={describedBy("name")}
                    onChange={(e) => onEdit(row.eventId, "name", e.target.value)}
                  />
                </Field>
                <Field
                  id={`${base}-phone`}
                  label={ti.colPhone}
                  error={errors.phone}
                  hint={row.prefill.phoneAmbiguous && !edit.phone ? ti.phoneAmbiguous : null}
                >
                  <div className="flex gap-2">
                    <select
                      className={`input w-auto min-w-24 shrink-0 px-2 ${FIELD_TEXT}`}
                      value={phone.dial}
                      disabled={!editable}
                      aria-label={t.booking.countryCode}
                      onChange={(e) => {
                        onEdit(row.eventId, "dial", e.target.value);
                        onEdit(row.eventId, "phone", joinPhone(e.target.value, phone.local));
                      }}
                    >
                      {PHONE_COUNTRIES.map((c) => (
                        <option key={c.iso} value={c.dial}>
                          {c.iso} +{c.dial}
                        </option>
                      ))}
                    </select>
                    <input
                      id={`${base}-phone`}
                      className={`input min-w-0 ${FIELD_TEXT}`}
                      type="tel"
                      inputMode="tel"
                      value={phone.local}
                      disabled={!editable}
                      aria-invalid={errors.phone ? true : undefined}
                      aria-describedby={describedBy("phone", row.prefill.phoneAmbiguous && !edit.phone)}
                      onChange={(e) => onEdit(row.eventId, "phone", joinPhone(phone.dial, e.target.value))}
                    />
                  </div>
                </Field>
                <Field id={`${base}-service`} label={ti.colService} error={errors.service}>
                  <select
                    id={`${base}-service`}
                    className={`input truncate ${FIELD_TEXT}`}
                    title={serviceName(edit.productId) ?? ti.chooseService}
                    value={edit.productId}
                    disabled={!editable}
                    aria-invalid={errors.service ? true : undefined}
                    aria-describedby={describedBy("service")}
                    onChange={(e) => onEdit(row.eventId, "productId", e.target.value)}
                  >
                    <option value="">{ti.chooseService}</option>
                    {data.services.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </Field>
                {row.isPast ? (
                  <Field id={`${base}-status`} label={ti.colStatus} error={null}>
                    <select
                      id={`${base}-status`}
                      className={`input truncate ${FIELD_TEXT}`}
                      value={edit.status ?? "COMPLETED"}
                      disabled={!editable}
                      onChange={(e) => onEdit(row.eventId, "status", e.target.value)}
                    >
                      <option value="COMPLETED">{ti.statusAttended}</option>
                      <option value="NO_SHOW">{ti.statusNoShow}</option>
                    </select>
                  </Field>
                ) : (
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">{ti.colStatus}</p>
                    {/* Same box as a field (border and padding), so the row lines up; it is text, not an input. */}
                    <p className="px-3 py-2 text-sm border border-transparent rounded-lg text-gray-700 dark:text-gray-200">
                      {ti.statusConfirmed}
                    </p>
                  </div>
                )}
                <Field id={`${base}-age`} label={ti.colAge} optional={ti.optional} error={errors.age}>
                  <input
                    id={`${base}-age`}
                    className={`input ${FIELD_TEXT}`}
                    inputMode="numeric"
                    maxLength={4}
                    value={edit.age}
                    disabled={!editable}
                    aria-invalid={errors.age ? true : undefined}
                    aria-describedby={describedBy("age")}
                    onChange={(e) => onEdit(row.eventId, "age", e.target.value)}
                  />
                </Field>
                <Field id={`${base}-email`} label={ti.colEmail} optional={ti.optional} error={errors.email}>
                  <input
                    id={`${base}-email`}
                    className={`input ${FIELD_TEXT}`}
                    type="email"
                    value={edit.email}
                    disabled={!editable}
                    aria-invalid={errors.email ? true : undefined}
                    aria-describedby={describedBy("email")}
                    onChange={(e) => onEdit(row.eventId, "email", e.target.value)}
                  />
                </Field>
                {asksCompanion && (
                  <Field id={`${base}-companion`} label={ti.colCompanion} optional={ti.optional} error={errors.companion} hint={ti.companionHint}>
                    <input
                      id={`${base}-companion`}
                      className={`input ${FIELD_TEXT}`}
                      maxLength={MAX_COMPANION_NAME}
                      autoComplete="off"
                      value={edit.companion}
                      disabled={!editable}
                      aria-invalid={errors.companion ? true : undefined}
                      aria-describedby={`${base}-companion-msg`}
                      onChange={(e) => onEdit(row.eventId, "companion", e.target.value)}
                    />
                  </Field>
                )}
              </div>
            )}
            {copyCount > 0 && (
              <div className="sm:pl-9">
                <button
                  type="button"
                  className={`btn-secondary inline-flex items-center gap-2 text-sm ${TOUCH_TARGET}`}
                  onClick={() => onCopy(row.eventId)}
                >
                  <Copy size={14} aria-hidden="true" />
                  {copyCount === 1 ? ti.copyToSameOne : fill(ti.copyToSameOther, { count: copyCount })}
                </button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
