"use client";
// src/components/ui/feedback/Dialog.tsx
// The only dark overlay of the app. It renders into document.body above any side panel, keeps Tab inside the box,
// gives focus back to the control that opened it, locks the page scroll, and closes with Escape or a click outside
// unless it must not close (dismissible=false) or its action is running (busy). Only the topmost dialog reacts to keys.
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { FOCUSABLE, canDismiss, nextFocusIndex } from "./dialog-logic";
import { LAYER_CLASS } from "./layers";

const SIZES = { sm: "max-w-md", md: "max-w-lg", lg: "max-w-2xl" } as const;

// Open dialogs, newest last: only the top one handles Escape and Tab. Scroll is locked while any is open.
const openStack: string[] = [];
let savedOverflow = "";

function lockScroll() {
  if (openStack.length === 1) {
    savedOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
}

function unlockScroll() {
  if (openStack.length === 0) document.body.style.overflow = savedOverflow;
}

interface Props {
  title: ReactNode;
  description?: ReactNode;
  onClose: () => void;
  children?: ReactNode;
  /** "alertdialog" for a message that must be read and answered (for example a password shown once). */
  role?: "dialog" | "alertdialog";
  /** False when Escape and a click outside must not close it. */
  dismissible?: boolean;
  /** True while its action runs: it cannot be closed meanwhile. */
  busy?: boolean;
  /** The control that takes focus first; by default the first control, or the box. */
  initialFocusRef?: RefObject<HTMLElement>;
  /** Shown left of the title (for example the danger icon). */
  icon?: ReactNode;
  size?: keyof typeof SIZES;
}

export default function Dialog({
  title,
  description,
  onClose,
  children,
  role = "dialog",
  dismissible = true,
  busy = false,
  initialFocusRef,
  icon,
  size = "sm",
}: Props) {
  const id = useId();
  const titleId = `${id}-title`;
  const descriptionId = `${id}-description`;
  const boxRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);

  // The latest values, read by the key listener without re-subscribing it on every render.
  const live = useRef({ onClose, dismissible, busy });
  live.current = { onClose, dismissible, busy };

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!mounted) return;
    const returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    openStack.push(id);
    lockScroll();
    (initialFocusRef?.current ?? focusables(boxRef.current)[0] ?? boxRef.current)?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (openStack[openStack.length - 1] !== id) return;
      if (e.key === "Escape") {
        // Stop it here so a side panel underneath does not close too.
        e.stopPropagation();
        if (canDismiss(live.current)) live.current.onClose();
        return;
      }
      if (e.key === "Tab") trapTab(e, boxRef.current);
    };
    window.addEventListener("keydown", onKeyDown, true);

    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      const index = openStack.indexOf(id);
      if (index >= 0) openStack.splice(index, 1);
      unlockScroll();
      if (returnTo?.isConnected) returnTo.focus();
    };
    // Runs once per opening; the props it needs are read through `live` and the refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, id]);

  if (!mounted) return null;

  return createPortal(
    <div
      className={`fixed inset-0 ${LAYER_CLASS.dialog} bg-black/40 flex items-center justify-center p-4 animate-in fade-in duration-150`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && canDismiss(live.current)) live.current.onClose();
      }}
    >
      <div
        ref={boxRef}
        tabIndex={-1}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        aria-busy={busy || undefined}
        style={{ fontFamily: "var(--font-family-base), system-ui, sans-serif" }}
        className={`outline-none w-full ${SIZES[size]} max-h-[calc(100dvh-2rem)] overflow-y-auto scrollbar-slim bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-xl shadow-lg border border-gray-200 dark:border-gray-800 p-6`}
      >
        <div className="flex items-start gap-4">
          {icon}
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-lg font-semibold text-gray-900 dark:text-white break-words [text-wrap:balance]">
              {title}
            </h2>
            {description && (
              <div id={descriptionId} className="mt-2 text-sm leading-relaxed text-gray-600 dark:text-gray-400 break-words whitespace-pre-line">
                {description}
              </div>
            )}
          </div>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}

function focusables(box: HTMLElement | null): HTMLElement[] {
  if (!box) return [];
  return Array.from(box.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === document.activeElement);
}

function trapTab(e: KeyboardEvent, box: HTMLElement | null) {
  const items = focusables(box);
  const current = items.indexOf(document.activeElement as HTMLElement);
  const next = nextFocusIndex(items.length, current, e.shiftKey);
  e.preventDefault();
  (next < 0 ? box : items[next])?.focus();
}
