"use client";
// src/components/ui/feedback/notify.tsx
// The only door to floating notices. Callers pass text that is already translated; for a failure use
// feedbackErrorText(t, err) so no raw server or provider message reaches the screen.
// One notice per action: when part of it worked and part did not, send one warning, not two notices.
import type { ReactElement } from "react";
import { toast } from "sonner";
import FeedbackToast, { type ToastAction } from "./FeedbackToast";
import { FEEDBACK_KINDS, UNDO_MS, type FeedbackKind } from "./feedback-kinds";

interface NotifyOptions {
  action?: ToastAction;
  /** Same id = the notice is replaced instead of stacked. */
  id?: string | number;
  durationMs?: number;
}

function show(kind: FeedbackKind, message: string, options: NotifyOptions = {}) {
  return toast.custom(
    (id) => <FeedbackToast kind={kind} message={message} action={options.action} onDismiss={() => toast.dismiss(id)} />,
    { id: options.id, duration: options.durationMs ?? FEEDBACK_KINDS[kind].durationMs }
  );
}

export const notify = {
  success: (message: string, options?: NotifyOptions) => show("success", message, options),
  info: (message: string, options?: NotifyOptions) => show("info", message, options),
  warning: (message: string, options?: NotifyOptions) => show("warning", message, options),
  /** Stays until it is closed. */
  error: (message: string, options?: NotifyOptions) => show("error", message, options),
  /** A light, reversible removal: the notice offers "Undo" for 5 seconds instead of asking first (D8). */
  undo: (message: string, undo: ToastAction) => show("success", message, { action: undo, durationMs: UNDO_MS }),
  /**
   * A notice with its own content (the WhatsApp assignment card): same corner, same stack and layer as the others,
   * so two notices never cover each other. The card brings its own close button through `dismiss`.
   */
  custom: (render: (dismiss: () => void) => ReactElement, options: { id: string | number; durationMs: number }) =>
    toast.custom((id) => render(() => toast.dismiss(id)), { id: options.id, duration: options.durationMs }),
  dismiss: (id?: string | number) => toast.dismiss(id),
};
