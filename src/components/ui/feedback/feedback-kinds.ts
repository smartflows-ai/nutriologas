// src/components/ui/feedback/feedback-kinds.ts
// How each kind of result looks and sounds: always an icon and a word, never color alone. Success takes the
// business color; error and warning take the fixed status tokens (--feedback-danger, --feedback-warning), the same
// for every business (owner's decision D5).
import type { Translations } from "@/i18n/types";

export type FeedbackKind = "success" | "error" | "warning" | "info";
export type FeedbackWord = keyof Translations["feedback"];
export type FeedbackIcon = "CircleCheck" | "CircleAlert" | "TriangleAlert" | "Info";

export interface FeedbackKindView {
  icon: FeedbackIcon;
  word: FeedbackWord;
  /** Text color of the icon and the word. */
  tone: string;
  /** "alert" is announced at once by a screen reader; "status" waits for a pause. */
  role: "status" | "alert";
  durationMs: number;
}

export const FEEDBACK_KINDS: Record<FeedbackKind, FeedbackKindView> = {
  success: { icon: "CircleCheck", word: "success", tone: "text-primary", role: "status", durationMs: 4000 },
  info: { icon: "Info", word: "info", tone: "text-gray-500 dark:text-gray-400", role: "status", durationMs: 4000 },
  warning: { icon: "TriangleAlert", word: "warning", tone: "text-[color:var(--feedback-warning)]", role: "status", durationMs: 6000 },
  error: { icon: "CircleAlert", word: "error", tone: "text-[color:var(--feedback-danger)]", role: "alert", durationMs: Infinity },
};

/** Floating notices: bottom right on every screen, the phone included (D9); at most three at once. */
export const TOAST_LAYOUT = { position: "bottom-right", visible: 3 } as const;

/** How long "Undo" stays after removing an item (D8). */
export const UNDO_MS = 5000;

/** How long "Saved" stays beside the button. */
export const SAVED_VISIBLE_MS = 3000;

export type InlineState = "idle" | "saving" | "saved" | "error";

export interface InlineStatusView {
  role: "status" | "alert";
  word: FeedbackWord;
  kind: FeedbackKind;
  spinning: boolean;
}

/** What the status beside a save button shows; null = nothing. */
export function inlineStatusView(state: InlineState): InlineStatusView | null {
  switch (state) {
    case "saving":
      return { role: "status", word: "saving", kind: "info", spinning: true };
    case "saved":
      return { role: "status", word: "saved", kind: "success", spinning: false };
    case "error":
      return { role: "alert", word: "error", kind: "error", spinning: false };
    default:
      return null;
  }
}
