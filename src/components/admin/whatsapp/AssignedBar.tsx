"use client";
// src/components/admin/whatsapp/AssignedBar.tsx
// The row above an open chat that has someone in charge and no open request: only the owner sees it, to change or
// release that person.
import AssignSelect, { type AssignSelectProps } from "./AssignSelect";

export default function AssignedBar(props: AssignSelectProps) {
  return (
    <div className="border-b border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 px-2 md:px-3 py-1.5 flex items-center justify-end">
      <AssignSelect {...props} />
    </div>
  );
}
