// src/components/ui/feedback/dialog-logic.ts
// Decisions Dialog and ConfirmDialog make, kept pure so they can be tested without a browser.

/** What can take focus inside a dialog. */
export const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Where Tab (or Shift+Tab) takes focus, so it never leaves the dialog.
 * `current` is the index of the focused control, or -1 when focus is on the box itself or outside.
 * Returns -1 when the dialog has no control: focus stays on the box.
 */
export function nextFocusIndex(count: number, current: number, backwards: boolean): number {
  if (count <= 0) return -1;
  if (current < 0) return backwards ? count - 1 : 0;
  return backwards ? (current - 1 + count) % count : (current + 1) % count;
}

export type ConfirmTone = "danger" | "neutral";

/** A dangerous question starts on the safe button, so Enter never deletes by accident. */
export function initialFocusTarget(tone: ConfirmTone): "cancel" | "confirm" {
  return tone === "danger" ? "cancel" : "confirm";
}

/** Escape and a click outside close the dialog only when it allows it and nothing is running. */
export function canDismiss({ dismissible, busy }: { dismissible: boolean; busy: boolean }): boolean {
  return dismissible && !busy;
}
