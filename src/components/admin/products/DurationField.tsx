"use client";
// src/components/admin/products/DurationField.tsx
// The duration of a service: an amount and a unit (minutes, hours or days). The form keeps whole minutes
// (src/lib/duration-units.ts); this field only changes how they are typed and read. While the person types, the text
// is theirs: a partial value is never rewritten, and a value that is not a valid duration reports null.
import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { DURATION_UNITS, minutesFrom, splitMinutes, type DurationUnit } from "@/lib/duration-units";
import { useTranslation } from "@/i18n";

interface Props {
  id: string;
  /** Stored duration in minutes, read once when the field mounts (give the field a `key` per product). */
  initialMinutes: number | null;
  onChange: (minutes: number | null) => void;
  /** Message under the field, already translated (a missing duration on a service people can book). */
  error?: string;
}

export default function DurationField({ id, initialMinutes, onChange, error }: Props) {
  const { t } = useTranslation();
  const [amount, setAmount] = useState(() => splitMinutes(initialMinutes).amount);
  const [unit, setUnit] = useState<DurationUnit>(() => splitMinutes(initialMinutes).unit);

  const labels: Record<DurationUnit, string> = {
    MINUTES: t.productsAdmin.durationUnitMinutes,
    HOURS: t.productsAdmin.durationUnitHours,
    DAYS: t.productsAdmin.durationUnitDays,
  };
  const invalid = amount.trim() !== "" && minutesFrom(amount, unit) === null;

  return (
    <div>
      <div className="flex gap-2">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          value={amount}
          onChange={(e) => {
            setAmount(e.target.value);
            onChange(minutesFrom(e.target.value, unit));
          }}
          placeholder={t.productsAdmin.durationPlaceholder}
          aria-invalid={invalid || Boolean(error)}
          className="input min-w-0 flex-1 bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-800"
        />
        <select
          aria-label={t.productsAdmin.durationUnitAria}
          value={unit}
          onChange={(e) => {
            const next = e.target.value as DurationUnit;
            setUnit(next);
            onChange(minutesFrom(amount, next));
          }}
          className="input w-[6.25rem] shrink-0 bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-800"
        >
          {DURATION_UNITS.map((value) => (
            <option key={value} value={value}>{labels[value]}</option>
          ))}
        </select>
      </div>
      {(invalid || error) && (
        <p className="flex items-start gap-1.5 text-xs text-red-600 dark:text-red-400 mt-1.5">
          <AlertTriangle size={14} className="shrink-0 mt-px" />
          <span>{invalid ? t.productsAdmin.durationInvalid : error}</span>
        </p>
      )}
    </div>
  );
}
