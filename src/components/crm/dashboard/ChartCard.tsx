// src/components/crm/dashboard/ChartCard.tsx
// A dashboard card: a title, an optional line under it, and either its chart or why there is none.
import type { ReactNode } from "react";

interface Props {
  title: string;
  description?: string;
  /** When set, it shows instead of the children. */
  empty?: string | null;
  className?: string;
  children: ReactNode;
}

export default function ChartCard({ title, description, empty, className = "", children }: Props) {
  return (
    <section className={`card min-w-0 ${className}`}>
      <h3 className="text-base font-semibold text-gray-900 dark:text-white">{title}</h3>
      {description && <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{description}</p>}
      <div className="mt-4">
        {empty ? <p className="text-sm text-gray-500 dark:text-gray-400 py-8 text-center">{empty}</p> : children}
      </div>
    </section>
  );
}
