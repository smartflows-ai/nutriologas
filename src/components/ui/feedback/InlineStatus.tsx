"use client";
// src/components/ui/feedback/InlineStatus.tsx
// The status beside a save button, on its right: "Saving…", "Saved" (check mark, business color) or the error.
// Always an icon and a word. "Saved" is announced politely, an error at once.
// Usage: <div className="flex items-center justify-end gap-3"><button …/><InlineStatus state={inline} message={error} /></div>
import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import { useTranslation } from "@/i18n";
import { FEEDBACK_KINDS, inlineStatusView, type InlineState } from "./feedback-kinds";

interface Props {
  state: InlineState;
  /** The translated error text, shown after the word "Error". */
  message?: string | null;
}

export default function InlineStatus({ state, message }: Props) {
  const { t } = useTranslation();
  const view = inlineStatusView(state);

  const isError = view?.kind === "error";

  // One announcing region per message, side by side and never nested: the polite status stays mounted (empty
  // during an error) so the next "Saving…" is announced; an error is inserted as its own alert.
  return (
    <span className="inline-flex min-w-0 items-start text-sm">
      <span role="status" className="inline-flex min-w-0 items-start gap-1.5">
        {view && !isError ? (
          <>
            {view.spinning ? (
              <LoaderCircle size={16} className="mt-0.5 shrink-0 animate-spin text-gray-400" aria-hidden="true" />
            ) : (
              <CircleCheck size={16} className={`mt-0.5 shrink-0 ${FEEDBACK_KINDS.success.tone}`} aria-hidden="true" />
            )}
            <span className="font-medium text-gray-600 dark:text-gray-300">{t.feedback[view.word]}</span>
          </>
        ) : null}
      </span>
      {view && isError ? (
        <span role="alert" className={`inline-flex min-w-0 items-start gap-1.5 ${FEEDBACK_KINDS.error.tone}`}>
          <CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span className="break-words">
            <span className="font-medium">{t.feedback[view.word]}</span>
            {message ? `: ${message}` : null}
          </span>
        </span>
      ) : null}
    </span>
  );
}
