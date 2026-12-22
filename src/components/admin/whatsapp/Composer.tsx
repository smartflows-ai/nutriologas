"use client";
// src/components/admin/whatsapp/Composer.tsx
// The box under an open chat: the owner can write to the contact; sending pauses the bot. Says why the bot is paused and
// offers to resume it. The input never locks while a message is sent, so the focus stays in it (the page keeps the ref).
import type { RefObject } from "react";
import { BotOff, Send } from "lucide-react";
import { useTranslation } from "@/i18n";
import { pausesBot, isHelpReason } from "@/lib/help-reasons";
import { PRIMARY_EDGE } from "@/components/admin/whatsapp/look";

interface Props {
  selectedChat: any;
  botOn: boolean;
  botBusy: boolean;
  draft: string;
  setDraft: (draft: string) => void;
  composerRef: RefObject<HTMLTextAreaElement>;
  onSend: () => void;
  onToggleBot: () => void;
}

export default function Composer({ selectedChat, botOn, botBusy, draft, setDraft, composerRef, onSend, onToggleBot }: Props) {
  const { t } = useTranslation();
  const whatsapp = t.crm.whatsapp;
  const pausedText =
    selectedChat.botPausedReason === "opted_out"
      ? whatsapp.help.reason.optedOut
      : selectedChat.botPausedReason === "owner_reply"
        ? whatsapp.botPausedByOwner
        : selectedChat.botPausedReason === "taken"
          ? whatsapp.help.pausedByTake
          : isHelpReason(selectedChat.botPausedReason) && pausesBot(selectedChat.botPausedReason)
            ? whatsapp.help.pausedForPerson
            : whatsapp.botPausedManual;
  // Paused: the reason, then the rule that sending keeps it paused. On: just the rule.
  const notice = botOn ? whatsapp.composerHint : `${pausedText} · ${whatsapp.composerHint}`;
  return (
    <div className="px-2 py-1.5 md:px-3 md:py-2 bg-gray-50 dark:bg-gray-950 border-t border-gray-100 dark:border-gray-800 space-y-1.5">
      {/* One line above the box (#250): why the bot is paused (or, with the bot on, that sending pauses it), with the way
          back at its end. The text cuts with an ellipsis, never the button. */}
      <div className="flex items-center justify-between gap-3 text-xs text-gray-500 dark:text-gray-400">
        <span className="flex items-center gap-1.5 min-w-0" title={notice}>
          <BotOff size={12} className="shrink-0" aria-hidden="true" />
          <span className="truncate">{notice}</span>
        </span>
        {/* An opt-out comes back only through "Reactivar mensajes" (above), never by turning the bot on. */}
        {!botOn && selectedChat.botPausedReason !== "opted_out" && (
          <button
            type="button"
            onClick={onToggleBot}
            disabled={botBusy}
            className="shrink-0 min-h-11 sm:min-h-0 text-primary underline underline-offset-2 disabled:opacity-50"
          >
            {t.crm.whatsapp.resumeBot}
          </button>
        )}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); onSend(); }} className="flex items-end gap-2">
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              onSend();
            }
          }}
          rows={1}
          maxLength={4096}
          ref={composerRef}
          placeholder={t.crm.whatsapp.composerPlaceholder}
          aria-label={t.crm.whatsapp.composerPlaceholder}
          className="flex-1 resize-none rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-3 py-2.5 sm:py-2 text-base sm:text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          aria-label={t.crm.whatsapp.sendMessage}
          title={t.crm.whatsapp.sendMessage}
          className={`shrink-0 min-h-11 min-w-11 sm:min-h-0 sm:min-w-0 p-2.5 flex items-center justify-center rounded-xl bg-primary text-[color:var(--on-primary)] hover:opacity-90 transition-opacity disabled:opacity-50 ${PRIMARY_EDGE}`}
        >
          <Send className="w-4 h-4" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
