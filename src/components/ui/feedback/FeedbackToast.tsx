"use client";
// src/components/ui/feedback/FeedbackToast.tsx
// One floating notice: icon + word + the message, an optional action (for example "Undo") and a close button.
// The word is plain text so it reads on any business color; the icon carries the color of its kind.
// An error is announced at once (role="alert"); the others politely (role="status").
import { CircleAlert, CircleCheck, Info, TriangleAlert, X, type LucideIcon } from "lucide-react";
import { useTranslation } from "@/i18n";
import { FEEDBACK_KINDS, type FeedbackIcon, type FeedbackKind } from "./feedback-kinds";

const ICONS: Record<FeedbackIcon, LucideIcon> = { CircleCheck, CircleAlert, TriangleAlert, Info };

export interface ToastAction {
  label: string;
  onClick: () => void;
}

interface Props {
  kind: FeedbackKind;
  message: string;
  action?: ToastAction;
  onDismiss: () => void;
}

export default function FeedbackToast({ kind, message, action, onDismiss }: Props) {
  const { t } = useTranslation();
  const view = FEEDBACK_KINDS[kind];
  const Icon = ICONS[view.icon];

  return (
    <div
      role={view.role}
      style={{ fontFamily: "var(--font-family-base), system-ui, sans-serif" }}
      className="flex w-full sm:w-[356px] items-start gap-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 p-4 shadow-lg text-sm"
    >
      <Icon size={18} className={`mt-0.5 shrink-0 ${view.tone}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-gray-900 dark:text-white">{t.feedback[view.word]}</p>
        <p className="mt-0.5 text-gray-600 dark:text-gray-300 break-words whitespace-pre-line">{message}</p>
        {action && (
          <button
            type="button"
            onClick={() => {
              action.onClick();
              onDismiss();
            }}
            className="mt-2 rounded font-semibold text-gray-900 dark:text-white underline underline-offset-2 decoration-primary hover:opacity-80 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
          >
            {action.label}
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={t.feedback.closeNotice}
        className="shrink-0 -m-1 p-1.5 rounded-md text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
