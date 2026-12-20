// src/components/admin/appointments/calendar/useTopDialog.ts
// A question opened on top of another panel (#225: DragConfirm and the "Regresar tu calendario" question inside the
// visit panel). It takes the focus on its main button and gives it back on close. Escape closes only this question:
// it is heard first (capture) and stopped there, so the panel underneath stays open, also while saving (arch).
import { useEffect, useRef, type RefObject } from "react";

export function useTopDialog(dialogRef: RefObject<HTMLElement>, onCancel: () => void, busy: boolean): void {
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.querySelector<HTMLElement>("[data-main]")?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      if (!busyRef.current) onCancelRef.current();
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      before?.focus({ preventScroll: true });
    };
  }, [dialogRef]);
}
