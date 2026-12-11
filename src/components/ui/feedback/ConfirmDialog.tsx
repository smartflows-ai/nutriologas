"use client";
// src/components/ui/feedback/ConfirmDialog.tsx
// The question before an action that deletes or cancels, messages someone, cuts something that keeps running, or
// loses unsaved work (rule in .claude/rules/newaigent/ui-tenant.md, "Asking and reporting").
// The title names the thing, the action button says verb + thing, a dangerous question starts on the safe button.
// While the action runs the button shows it and nothing can close the dialog. When onConfirm returns a promise that
// rejects, the translated error shows inside the dialog and the button is available again.
import { useRef, useState, type ReactNode } from "react";
import { CircleAlert, LoaderCircle, TriangleAlert } from "lucide-react";
import { useTranslation } from "@/i18n";
import Dialog from "./Dialog";
import { createActionRunner, IDLE_ACTION, type ActionState } from "./action-runner";
import { initialFocusTarget, type ConfirmTone } from "./dialog-logic";
import { feedbackErrorText } from "./feedback-error";

export interface ConfirmDialogProps {
  title: ReactNode;
  description?: ReactNode;
  confirmLabel: string;
  /** "Cancel" by default; pass t.feedback.back when the action itself is called "Cancel …". */
  cancelLabel?: string;
  tone?: ConfirmTone;
  /** Shown on the button while the action runs ("Deleting…"); t.feedback.working by default. */
  busyLabel?: string;
  onConfirm: () => void | Promise<unknown>;
  onCancel: () => void;
  /** Which button takes focus first; by default the safe one on a dangerous question, the action otherwise. */
  initialFocus?: "cancel" | "confirm";
  /** The caller's own running flag, for actions it tracks itself. */
  busy?: boolean;
  /** The caller's own translated error, for actions it tracks itself. */
  error?: string | null;
}

function isThenable(value: unknown): value is Promise<unknown> {
  return typeof (value as Promise<unknown> | undefined)?.then === "function";
}

export default function ConfirmDialog({
  title,
  description,
  confirmLabel,
  cancelLabel,
  tone = "neutral",
  busyLabel,
  onConfirm,
  onCancel,
  initialFocus,
  busy = false,
  error = null,
}: ConfirmDialogProps) {
  const { t } = useTranslation();
  const [state, setState] = useState<ActionState>(IDLE_ACTION);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  // Runs onConfirm once even on a double click; a rejected promise becomes a translated error inside the dialog.
  const runnerRef = useRef<ReturnType<typeof createActionRunner> | null>(null);
  const live = useRef({ onConfirm, t });
  live.current = { onConfirm, t };
  runnerRef.current ??= createActionRunner(
    async () => {
      const result = live.current.onConfirm();
      if (isThenable(result)) await result;
    },
    { onChange: setState, toErrorText: (err) => feedbackErrorText(live.current.t, err) }
  );

  const isBusy = busy || state.status === "busy";
  const shownError = error ?? state.error;
  const isDanger = tone === "danger";

  return (
    <Dialog
      title={title}
      description={description}
      onClose={onCancel}
      busy={isBusy}
      initialFocusRef={(initialFocus ?? initialFocusTarget(tone)) === "cancel" ? cancelRef : confirmRef}
      icon={
        isDanger ? (
          <span className="w-10 h-10 rounded-full bg-[color:var(--feedback-danger-soft)] text-[color:var(--feedback-danger)] flex items-center justify-center shrink-0">
            <TriangleAlert size={20} aria-hidden="true" />
          </span>
        ) : undefined
      }
    >
      {shownError && (
        <p role="alert" className="mt-4 flex items-start gap-2 text-sm text-[color:var(--feedback-danger)]">
          <CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span className="break-words">
            <strong className="font-semibold">{t.feedback.error}:</strong> {shownError}
          </span>
        </p>
      )}
      <div className="flex flex-col-reverse sm:flex-row gap-2.5 sm:justify-end mt-6">
        <button
          ref={cancelRef}
          type="button"
          onClick={onCancel}
          disabled={isBusy}
          className="btn-ghost px-5 py-2.5 text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {cancelLabel ?? t.feedback.cancel}
        </button>
        <button
          ref={confirmRef}
          type="button"
          onClick={() => void runnerRef.current?.run()}
          disabled={isBusy}
          aria-busy={isBusy || undefined}
          className={
            isDanger
              ? "inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[color:var(--feedback-danger)] text-[color:var(--on-danger)] hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
              : "btn-primary inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold"
          }
        >
          {isBusy && <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />}
          {isBusy ? busyLabel ?? t.feedback.working : confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}
