"use client";
// src/components/admin/appointments/calendar/VisitSheet.tsx
// Tapping a visit on the calendar opens this panel with its detail and all its actions (#225, VisitDetail).
// From the right on larger screens, the whole screen on phones; Escape, the close button and the backdrop close it.
// Like the other dialogs it takes the focus when it opens; it also gives it back on close and holds the page still.
import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { useTranslation } from "@/i18n";

interface Props {
  readonly title: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
}

export default function VisitSheet({ title, onClose, children }: Props) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDivElement>(null);
  // The latest onClose, so the key listener is set once.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Never scroll the page behind to the panel or back (owner, 2026-12-20: opening a visit made the page jump).
    dialogRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      before?.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[55] flex justify-end bg-black/40" onClick={onClose}>
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="visit-sheet-title"
        className="flex h-full w-full flex-col outline-none bg-white dark:bg-gray-950 sm:max-w-lg sm:border-l sm:border-gray-200 sm:dark:border-gray-800"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-gray-200 dark:border-gray-800 px-4 py-3">
          <h2 id="visit-sheet-title" className="text-base font-semibold text-gray-900 dark:text-white">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.agenda.calendarView.close}
            title={t.agenda.calendarView.close}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 sm:h-9 sm:w-9"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {/* The content brings its own spacing and its foot (VisitDetail): the foot holds the safe-area inset. */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">{children}</div>
      </div>
    </div>
  );
}
