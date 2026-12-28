// src/components/crm/dashboard/BarList.tsx
// Named amounts as rows with a thin bar: the name and the number are text, so a long name wraps and nothing depends
// on color.
import Link from "next/link";

export interface BarItem {
  label: string;
  value: number;
  /** What to print; the number itself when absent. */
  text?: string;
  href?: string;
}

interface Props {
  items: BarItem[];
  /** The number a full bar stands for; the biggest value when absent. */
  total?: number;
}

export default function BarList({ items, total }: Props) {
  const full = total ?? Math.max(...items.map((item) => item.value), 0);
  return (
    <ul className="space-y-3">
      {items.map((item, index) => {
        const share = full === 0 ? 0 : Math.round((item.value / full) * 100);
        const row = (
          <>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 break-words text-gray-700 dark:text-gray-200">{item.label}</span>
              <span className="shrink-0 font-semibold text-gray-900 dark:text-white">{item.text ?? item.value}</span>
            </div>
            <div className="mt-1 h-2 rounded bg-gray-100 dark:bg-gray-800" aria-hidden="true">
              <div className="h-2 rounded" style={{ width: `${share}%`, background: "var(--chart-brand)" }} />
            </div>
          </>
        );
        return (
          // Two services can carry the same name.
          <li key={`${index}-${item.label}`}>
            {item.href ? (
              <Link href={item.href} className="block rounded hover:bg-gray-50 dark:hover:bg-gray-800">
                {row}
              </Link>
            ) : (
              row
            )}
          </li>
        );
      })}
    </ul>
  );
}
