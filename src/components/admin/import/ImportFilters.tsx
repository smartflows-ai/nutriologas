"use client";
// src/components/admin/import/ImportFilters.tsx
// Ticket #201: what the import table hides by shape (all-day events, repeating series with no phone), and the colors
// found in the calendar to look at one or several of them (owner, 30-nov). The app never says what a color is for:
// it only shows the ones it found. Nothing hidden is lost: one click shows it.
import { Check } from "lucide-react";
import { useTranslation } from "@/i18n";
import { fill } from "@/lib/utils";
import { EventColorDot } from "./EventColor";
import type { ImportData } from "./useImportTable";
import { TOUCH_TARGET } from "./touch";

export interface FilterState {
  readonly showAllDay: boolean;
  readonly showSeries: boolean;
  readonly onlyPending: boolean;
  /** Colors the person chose to look at (empty: every color). The event's color number, or "calendar". */
  readonly onlyColors: ReadonlySet<string>;
}

export const colorKey = (colorId: string | null) => colorId ?? "calendar";

interface Props {
  readonly data: ImportData;
  readonly filters: FilterState;
  readonly onChange: (next: FilterState) => void;
  /** Rows of each color that the other filters let through: the number next to a color is what choosing it shows. */
  readonly colorCounts: ReadonlyMap<string, number>;
  /** Rows already in Citas (imported before, or booked here or by the WhatsApp assistant). */
  readonly alreadyCount: number;
}

function CheckRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className={`flex items-center gap-2 text-sm text-gray-700 dark:text-gray-200 cursor-pointer ${TOUCH_TARGET}`}>
      <input type="checkbox" className="check-themed" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export default function ImportFilters({ data, filters, onChange, colorCounts, alreadyCount }: Props) {
  const { t } = useTranslation();
  const ti = t.importCalendar;
  const allDay = data.rows.filter((r) => r.hidden === "all_day").length;
  const series = data.rows.filter((r) => r.hidden === "series").length;

  const toggleColor = (key: string) => {
    const next = new Set(filters.onlyColors);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    onChange({ ...filters, onlyColors: next });
  };
  const chipClass = (on: boolean) =>
    `inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm transition-colors duration-150 ${TOUCH_TARGET} ${
      on
        ? "border-primary text-gray-900 dark:text-white font-medium"
        : "border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-primary"
    }`;

  return (
    <div className="card p-4 space-y-4">
      <div className="flex flex-col gap-3">
        {alreadyCount > 0 && (
          <div>
            {/* Same form as the other filters: unticked on entry, ticking it shows them. */}
            <CheckRow
              label={fill(ti.showAlready, { count: alreadyCount })}
              checked={!filters.onlyPending}
              onChange={(on) => onChange({ ...filters, onlyPending: !on })}
            />
            <p className="mt-1 ml-7 text-xs text-gray-500 dark:text-gray-400">{ti.alreadyNote}</p>
          </div>
        )}
        {allDay > 0 && (
          <CheckRow label={fill(ti.showAllDay, { count: allDay })} checked={filters.showAllDay} onChange={(on) => onChange({ ...filters, showAllDay: on })} />
        )}
        {series > 0 && (
          <div>
            <CheckRow label={fill(ti.showSeries, { count: series })} checked={filters.showSeries} onChange={(on) => onChange({ ...filters, showSeries: on })} />
            <p className="mt-1 ml-7 text-xs text-gray-500 dark:text-gray-400 max-w-md">{ti.seriesNote}</p>
          </div>
        )}
      </div>

      {!filters.showSeries && data.series.length > 0 && (
        <ul className="text-sm text-gray-500 dark:text-gray-400 space-y-1">
          {data.series.map((s) => (
            <li key={s.seriesId} className="break-words">
              {s.count === 1
                ? fill(ti.seriesLineOne, { title: s.title || "-" })
                : fill(ti.seriesLineOther, { title: s.title || "-", count: s.count })}
            </li>
          ))}
        </ul>
      )}

      {data.colors.length > 0 && (
        <div className="space-y-2">
          <div>
            <p className="text-sm font-medium text-gray-700 dark:text-gray-200">{ti.colorFilter}</p>
            <p className="text-sm text-gray-500 dark:text-gray-400">{ti.colorFilterHint}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={filters.onlyColors.size === 0}
              onClick={() => onChange({ ...filters, onlyColors: new Set() })}
              className={chipClass(filters.onlyColors.size === 0)}
            >
              {filters.onlyColors.size === 0 && <Check size={14} aria-hidden="true" />}
              {ti.allColors}
            </button>
            {data.colors.map((c, index) => {
              const key = colorKey(c.colorId);
              const on = filters.onlyColors.has(key);
              const count = colorCounts.get(key) ?? 0;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={on}
                  aria-label={fill(ti.colorChipLabel, { position: index + 1, count })}
                  title={fill(ti.colorChipLabel, { position: index + 1, count })}
                  onClick={() => toggleColor(key)}
                  className={chipClass(on)}
                >
                  {on && <Check size={14} aria-hidden="true" />}
                  <EventColorDot hex={c.hex} />
                  <span aria-hidden="true">{count}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
