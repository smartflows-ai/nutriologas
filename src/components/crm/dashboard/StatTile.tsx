// src/components/crm/dashboard/StatTile.tsx
// One headline number, with how it changed against the period before. The change is a word and an arrow, never a
// color alone: up is not good for every number.
import { ArrowDownRight, ArrowUpRight, Minus, type LucideIcon } from "lucide-react";

interface Props {
  label: string;
  value: string;
  sub?: string;
  icon: LucideIcon;
  /** Percent change, or null when there is nothing to compare with. */
  delta?: number | null;
  deltaLabel?: string;
  /** What follows the change: "%" for amounts, " pts" for a rate. */
  deltaSuffix?: string;
}

export default function StatTile({ label, value, sub, icon: Icon, delta = null, deltaLabel, deltaSuffix = "%" }: Props) {
  const Arrow = delta === null || delta === 0 ? Minus : delta > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <div className="card min-w-0">
      <div className="flex items-start justify-between gap-2 mb-2 min-h-[2.75rem]">
        <span className="text-sm text-gray-500 dark:text-gray-400">{label}</span>
        <Icon size={18} className="shrink-0 text-gray-400" aria-hidden="true" />
      </div>
      {/* A long amount gets smaller instead of breaking in the middle of the number. */}
      <p className={`${value.length > 11 ? "text-base sm:text-lg" : "text-2xl"} font-semibold text-gray-900 dark:text-white break-words`}>{value}</p>
      {delta !== null && (
        <p className="mt-1 flex items-center gap-1 text-xs text-gray-600 dark:text-gray-300">
          <Arrow size={14} aria-hidden="true" />
          {delta > 0 ? "+" : ""}
          {delta}{deltaSuffix} {deltaLabel}
        </p>
      )}
      {sub && <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{sub}</p>}
    </div>
  );
}
