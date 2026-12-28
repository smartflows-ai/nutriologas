"use client";
// src/components/crm/dashboard/TimeChart.tsx
// Amounts over the period as columns, stacked when there are parts. One y axis. Legend for two series or more, and
// the same numbers in a table for screen readers.
import { useId } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type Look = "hatched" | "dotted" | "outline";

export interface Series {
  key: string;
  label: string;
  color: string;
  /** A shape besides the color, for parts a gray or very dark business color would make look alike. */
  look?: Look;
  /** Shown next to the legend name: the period's count for this part. */
  total?: number;
}

export type TimeRow = { label: string } & Record<string, number | string>;

interface Props {
  data: TimeRow[];
  series: Series[];
  caption: string;
  /** Currency formatting for money charts; plain counts otherwise. */
  money?: { locale: string };
}

const TICK = { fontSize: 12, fill: "var(--chart-text)" };

// A repeated mark on the surface: lines for "hatched", dots for "dotted".
function Pattern({ id, color, look }: { id: string; color: string; look: "hatched" | "dotted" }) {
  if (look === "dotted") {
    return (
      <pattern id={id} width="6" height="6" patternUnits="userSpaceOnUse">
        <rect width="6" height="6" fill="var(--chart-surface)" />
        <circle cx="3" cy="3" r="1.6" fill={color} />
      </pattern>
    );
  }
  return (
    <pattern id={id} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="5" height="5" fill="var(--chart-surface)" />
      <rect width="3" height="5" fill={color} />
    </pattern>
  );
}

// A light tint with its own edge: it reads as a part of the chart, not as an empty space.
const outlineFill = (color: string) => `color-mix(in srgb, ${color} 30%, var(--chart-surface))`;

export default function TimeChart({ data, series, caption, money }: Props) {
  // Pattern ids are per chart; useId's colons are not valid inside url(#...).
  const id = useId().replace(/:/g, "");
  const patternId = (key: string) => `${id}-${key}`;
  const fillOf = (s: Series) => {
    if (s.look === "outline") return outlineFill(s.color);
    if (s.look === "hatched" || s.look === "dotted") return `url(#${patternId(s.key)})`;
    return s.color;
  };
  const format = (value: number) =>
    money
      ? new Intl.NumberFormat(money.locale, { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(value)
      : String(value);

  return (
    <div className="relative">
      {series.length > 1 && (
        <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1">
          {series.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-300">
              <svg width="12" height="12" aria-hidden="true">
                <rect x="1" y="1" width="10" height="10" rx="2" fill={fillOf(s)} stroke={s.color}
                  strokeWidth={s.look === "outline" ? 1.5 : 1} />
              </svg>
              {s.label}
              {s.total !== undefined && <span className="tabular-nums text-gray-500 dark:text-gray-400">({s.total})</span>}
            </li>
          ))}
        </ul>
      )}
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={data} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
          <defs>
            {series.map((s) =>
              s.look === "hatched" || s.look === "dotted" ? (
                <Pattern key={s.key} id={patternId(s.key)} color={s.color} look={s.look} />
              ) : null,
            )}
          </defs>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="label" tick={TICK} tickLine={false} axisLine={false} minTickGap={12} />
          <YAxis tick={TICK} tickLine={false} axisLine={false} allowDecimals={false} tickFormatter={format} width="auto" />
          <Tooltip
            cursor={{ fill: "var(--chart-faint)", opacity: 0.4 }}
            contentStyle={{ background: "var(--chart-surface)", border: "1px solid var(--chart-faint)", borderRadius: 8 }}
            labelStyle={{ color: "var(--chart-text)" }}
            itemStyle={{ color: "var(--chart-ink)" }}
            // The same order as the legend (Recharts 3 sorts by name unless told).
            itemSorter={(item) => series.findIndex((s) => s.key === item.dataKey)}
            formatter={(value, name) => [format(Number(value)), name]}
          />
          {series.map((s) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              name={s.label}
              stackId="all"
              fill={fillOf(s)}
              stroke={s.look === "outline" ? s.color : "var(--chart-surface)"}
              strokeWidth={s.look === "outline" ? 1.5 : 1}
              maxBarSize={32}
              isAnimationActive={false}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
      {/* The box hides it: a table ignores a width of 1px and would make a phone scroll sideways. */}
      <div className="sr-only">
        <table>
          <caption>{caption}</caption>
          <thead>
            <tr>
              <th />
              {series.map((s) => (
                <th key={s.key} scope="col">
                  {s.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((row) => (
              <tr key={row.label}>
                <th scope="row">{row.label}</th>
                {series.map((s) => (
                  <td key={s.key}>{format(Number(row[s.key]))}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
