"use client";
// src/components/shared/ConfirmModal.tsx
// Kept with the same props for the screens that already use it; it is now a thin wrapper over the shared
// ConfirmDialog (src/components/ui/feedback/), so those screens get its focus, layer and busy handling.
// New code uses ConfirmDialog or useConfirm directly. Removed in the last PR of the plan (group G).
import ConfirmDialog from "@/components/ui/feedback/ConfirmDialog";

interface Props {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  variant?: "danger" | "primary";
  // True while the confirmed action is running: the button is disabled so a second click cannot repeat it.
  isBusy?: boolean;
}

export default function ConfirmModal({ title, message, confirmLabel, onConfirm, onCancel, variant = "primary", isBusy = false }: Props) {
  return (
    <ConfirmDialog
      title={title}
      description={message}
      confirmLabel={confirmLabel}
      onConfirm={onConfirm}
      onCancel={onCancel}
      tone={variant === "danger" ? "danger" : "neutral"}
      busy={isBusy}
      // Old callers (disconnect, password reset, import) were never reviewed for Enter-to-confirm: keep the safe start.
      initialFocus="cancel"
    />
  );
}
