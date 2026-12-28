"use client";
// src/components/crm/dashboard/LazyTimeChart.tsx
// The chart library is the heaviest thing on the dashboard: it loads after the page, into a box of the chart's height.
import dynamic from "next/dynamic";

const LazyTimeChart = dynamic(() => import("./TimeChart"), {
  ssr: false,
  loading: () => <div className="h-[220px] rounded bg-gray-100 dark:bg-gray-800" aria-hidden="true" />,
});

export default LazyTimeChart;
