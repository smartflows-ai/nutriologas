"use client";
// src/components/ui/feedback/useConfirm.tsx
// The short way to ask from any button, without dialog state in the screen:
//   const { confirm, confirmDialog } = useConfirm();
//   if (await confirm({ title, confirmLabel, tone: "danger", action: () => remove(id) })) notify.success(...);
//   return <>{...}{confirmDialog}</>;
// With `action`, the dialog runs it (busy state, error inside) and resolves true once it succeeded.
// Without it, the dialog resolves true as soon as the person confirms. Cancel, Escape or a click outside resolve false.
import { useCallback, useRef, useState } from "react";
import ConfirmDialog, { type ConfirmDialogProps } from "./ConfirmDialog";

export type ConfirmOptions = Omit<ConfirmDialogProps, "onConfirm" | "onCancel" | "busy" | "error"> & {
  action?: () => Promise<unknown>;
};

interface Pending {
  options: ConfirmOptions;
  resolve: (confirmed: boolean) => void;
}

export function useConfirm() {
  const [pending, setPending] = useState<Pending | null>(null);
  const pendingRef = useRef<Pending | null>(null);
  pendingRef.current = pending;

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        // A new question answers an unanswered one with "no".
        pendingRef.current?.resolve(false);
        setPending({ options, resolve });
      }),
    []
  );

  const settle = (confirmed: boolean) => {
    pending?.resolve(confirmed);
    setPending(null);
  };

  const confirmDialog = pending ? (
    <ConfirmDialog
      {...pending.options}
      onCancel={() => settle(false)}
      onConfirm={async () => {
        if (pending.options.action) await pending.options.action();
        settle(true);
      }}
    />
  ) : null;

  return { confirm, confirmDialog };
}
