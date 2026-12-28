// src/components/crm/dashboard/Heatmap.tsx
// When things happen: weekdays by hour, one color from faint to full. It is a real table, so the numbers are there
// for a screen reader and on hover.
import type { Heatmap as HeatmapData } from "@/lib/dashboard/metrics";

interface Props {
  data: HeatmapData;
  /** Monday first. */
  weekdays: string[];
  caption: string;
}

const MIN_TONE = 20;
const CROWDED_HOURS = 12;

export default function Heatmap({ data, weekdays, caption }: Props) {
  const step = data.hours.length > CROWDED_HOURS ? 2 : 1;
  return (
    <table className="relative w-full table-fixed border-separate" style={{ borderSpacing: 2 }}>
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr>
          <th className="w-9" />
          {data.hours.map((hour, i) => (
            <th key={hour} scope="col" className="text-xs font-normal text-gray-500 dark:text-gray-400">
              <span className={i % step === 0 ? "" : "sr-only"}>{hour}</span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {weekdays.map((day, weekday) => (
          <tr key={day}>
            <th scope="row" className="text-left text-xs font-normal text-gray-500 dark:text-gray-400">
              {day}
            </th>
            {data.hours.map((hour, i) => {
              const count = data.cells[weekday][i];
              const tone = Math.round(MIN_TONE + (100 - MIN_TONE) * (count / data.max));
              return (
                <td
                  key={hour}
                  title={`${day} ${hour}:00: ${count}`}
                  className={`h-6 rounded-sm ${count === 0 ? "bg-gray-100 dark:bg-gray-800" : ""}`}
                  style={count === 0 ? undefined : { background: `color-mix(in srgb, var(--chart-brand) ${tone}%, transparent)` }}
                >
                  <span className="sr-only">{count}</span>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
