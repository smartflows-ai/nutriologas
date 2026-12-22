"use client";
// src/components/admin/whatsapp/ReactionPicker.tsx
// Ticket #250, rule 7: the button that opens the row of six reactions, and the row. The emoji of these six buttons is the
// ONLY exception to the "no emojis" rule of the screen: what is sent is the emoji itself. Each one has its own name as
// aria-label. Tapping the reaction already put removes it; tapping another replaces it (one per person and message).
// The bubble that holds it is `relative` and `group`; the page sends the reaction (nothing is shown before the server says yes).
import { useEffect, useRef } from "react";
import { SmilePlus } from "lucide-react";
import { useTranslation } from "@/i18n";
import { REACTION_EMOJIS } from "@/lib/chat-react-rules";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The row opens under the bubble when there is no room above it. */
  below: boolean;
  /** The bubble is the business's own: the button sits on its left, the row on its right edge. */
  fromMe: boolean;
  /** The reaction the business already has on this message ("" for none). */
  current: string;
  busy: boolean;
  onPick: (emoji: string) => void;
}

export function ReactionPicker({ open, onOpenChange, below, fromMe, current, busy, onPick }: Props) {
  const { t } = useTranslation();
  const rootRef = useRef<HTMLDivElement>(null);
  const names = [
    t.crm.whatsapp.reactNameThumbsUp,
    t.crm.whatsapp.reactNameHeart,
    t.crm.whatsapp.reactNameLaugh,
    t.crm.whatsapp.reactNameSurprised,
    t.crm.whatsapp.reactNameSad,
    t.crm.whatsapp.reactNameThanks,
  ];

  // Escape and a tap outside close the row.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onOpenChange(false);
    };
    const onOutside = (event: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) onOpenChange(false);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("touchstart", onOutside);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("touchstart", onOutside);
    };
  }, [open, onOpenChange]);

  return (
    <div ref={rootRef}>
      <button
        type="button"
        onClick={() => onOpenChange(!open)}
        aria-label={t.crm.whatsapp.reactToMessage}
        title={t.crm.whatsapp.reactToMessage}
        aria-haspopup="true"
        aria-expanded={open}
        className={`absolute top-1/2 -translate-y-1/2 ${fromMe ? "-left-10" : "-right-10"} min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 flex items-center justify-center rounded-full text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition-opacity [@media(hover:none)]:hidden ${open ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100"}`}
      >
        <SmilePlus className="w-4 h-4" aria-hidden="true" />
      </button>
      {open && (
        <div
          role="group"
          aria-label={t.crm.whatsapp.reactToMessage}
          className={`absolute z-20 ${below ? "top-full mt-5" : "bottom-full mb-1"} ${fromMe ? "right-0" : "left-0"} flex gap-0.5 rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-1`}
        >
          {REACTION_EMOJIS.map((emoji, index) => {
            const name = names[index];
            return (
              <button
                key={emoji}
                type="button"
                disabled={busy}
                aria-label={name}
                title={name}
                aria-pressed={emoji === current}
                onClick={() => {
                  onPick(emoji === current ? "" : emoji);
                  onOpenChange(false);
                }}
                className={`min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 flex items-center justify-center rounded-full text-xl leading-none hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-50 ${emoji === current ? "bg-gray-200 dark:bg-gray-700" : ""}`}
              >
                {emoji}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
