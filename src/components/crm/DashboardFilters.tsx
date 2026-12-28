"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTranslation } from "@/i18n";
import { parseRange } from "@/lib/dashboard/period";

export default function DashboardFilters() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t } = useTranslation();
  const d = t.crm.dashboard;

  const handleRangeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("range", e.target.value);
    router.push(`?${params.toString()}`);
  };

  return (
    <label className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300 w-full sm:w-auto">
      <span className="shrink-0">{d.period}</span>
      <select name="range" className="input sm:w-52" value={parseRange(searchParams.get("range"))} onChange={handleRangeChange}>
        <option value="7d">{d.last7d}</option>
        <option value="30d">{d.last30d}</option>
        <option value="thisMonth">{d.thisMonth}</option>
        <option value="allTime">{d.allTime}</option>
      </select>
    </label>
  );
}
