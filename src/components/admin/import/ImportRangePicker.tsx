"use client";
// src/components/admin/import/ImportRangePicker.tsx
// Ticket #201: which dates of the calendar the screen reads (owner, 30-nov). Quick choices plus "pick dates", with
// the same rule the server applies (import-range.ts), so a wrong span is said next to the fields before asking.
import { useState } from "react";
import { Check } from "lucide-react";
import { useTranslation } from "@/i18n";
import { translateApiError } from "@/i18n/validation";
import { addClinicDays } from "@/lib/clinic-time";
import { DEFAULT_RANGE_DAYS, addCalendarMonths, rangeLimits, resolveImportRange, todayKey } from "@/lib/import-range";
import { FIELD_TEXT, TOUCH_TARGET } from "./touch";

export interface DayRange {
  readonly from: string;
  readonly to: string;
}

type Choice = "next30" | "next3m" | "last3m" | "custom";

interface Props {
  /** The days being shown now. */
  readonly current: DayRange;
  readonly zone: string;
  readonly disabled: boolean;
  readonly onPick: (range: DayRange) => void;
}

const QUICK_MONTHS = 3;

function quickRanges(today: string): Record<Exclude<Choice, "custom">, DayRange> {
  return {
    next30: { from: today, to: addClinicDays(today, DEFAULT_RANGE_DAYS) },
    next3m: { from: today, to: addCalendarMonths(today, QUICK_MONTHS) },
    last3m: { from: addCalendarMonths(today, -QUICK_MONTHS), to: today },
  };
}

export default function ImportRangePicker({ current, zone, disabled, onPick }: Props) {
  const { t } = useTranslation();
  const ti = t.importCalendar;
  const now = new Date();
  const quick = quickRanges(todayKey(now, zone));
  const limits = rangeLimits(now, zone);
  const matching = (Object.keys(quick) as (keyof typeof quick)[]).find(
    (key) => quick[key].from === current.from && quick[key].to === current.to
  );
  const [customOpen, setCustomOpen] = useState(false);
  const [from, setFrom] = useState(current.from);
  const [to, setTo] = useState(current.to);
  const [error, setError] = useState<string | null>(null);
  const active: Choice = customOpen || !matching ? "custom" : matching;

  const chipClass = (on: boolean) =>
    `inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm transition-colors duration-150 ${TOUCH_TARGET} ${
      on
        ? "border-primary text-gray-900 dark:text-white font-medium"
        : "border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-primary"
    }`;
  const quickLabel: Record<keyof typeof quick, string> = {
    next30: ti.rangeNext30,
    next3m: ti.rangeNext3m,
    last3m: ti.rangeLast3m,
  };

  const search = () => {
    const checked = resolveImportRange({ from, to, now, zone });
    if (!checked.ok) {
      setError(translateApiError(t, checked.error) ?? null);
      return;
    }
    setError(null);
    onPick({ from, to });
  };

  return (
    <div className="space-y-3">
      <div role="group" aria-label={ti.rangeLabel} className="flex flex-wrap gap-2">
        {(Object.keys(quick) as (keyof typeof quick)[]).map((key) => {
          const on = active === key;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={on}
              disabled={disabled}
              onClick={() => {
                setCustomOpen(false);
                setError(null);
                onPick(quick[key]);
              }}
              className={chipClass(on)}
            >
              {on && <Check size={14} aria-hidden="true" />}
              {quickLabel[key]}
            </button>
          );
        })}
        <button
          type="button"
          aria-pressed={active === "custom"}
          aria-expanded={customOpen}
          disabled={disabled}
          onClick={() => {
            setFrom(current.from);
            setTo(current.to);
            setCustomOpen((open) => !open);
          }}
          className={chipClass(active === "custom")}
        >
          {active === "custom" && <Check size={14} aria-hidden="true" />}
          {ti.rangeCustom}
        </button>
      </div>

      {customOpen && (
        // On a narrow screen: From, To and Search one under the other, full width (#207). From sm, one line as before.
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
          <label className="text-sm text-gray-700 dark:text-gray-200">
            <span className="block mb-1">{ti.rangeFrom}</span>
            <input
              type="date"
              className={`input ${FIELD_TEXT}`}
              value={from}
              min={limits.min}
              max={limits.max}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "import-range-error" : undefined}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label className="text-sm text-gray-700 dark:text-gray-200">
            <span className="block mb-1">{ti.rangeTo}</span>
            <input
              type="date"
              className={`input ${FIELD_TEXT}`}
              value={to}
              min={limits.min}
              max={limits.max}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "import-range-error" : undefined}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
          <button type="button" className={`btn-secondary w-full sm:w-auto ${TOUCH_TARGET}`} disabled={disabled} onClick={search}>
            {ti.rangeSearch}
          </button>
          {error && (
            <p id="import-range-error" role="alert" className="w-full text-sm text-red-600 dark:text-red-400">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
