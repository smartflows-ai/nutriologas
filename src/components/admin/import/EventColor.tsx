"use client";
// src/components/admin/import/EventColor.tsx
// Ticket #201: the color an event has in the business's calendar, shown as a dot only. Google gives a code and a hex
// but no name, and a name table of our own could disagree with what Google shows, so no name is shown (owner,
// 30-nov). Information for the person only: no color means anything in the code.

/** The dot only: the event's own color, or its calendar's, read from the calendar (data, not a style of the app). */
export function EventColorDot({ hex }: { hex: string | null }) {
  return (
    <span
      aria-hidden="true"
      className="inline-block w-3 h-3 rounded-full border border-gray-300 dark:border-gray-600 shrink-0"
      style={hex ? { backgroundColor: hex } : undefined}
    />
  );
}
