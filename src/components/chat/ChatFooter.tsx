"use client";
// src/components/chat/ChatFooter.tsx
// Under the conversation: the credits notice, the questions not asked yet and the text box.
import { AlertTriangle, Zap } from "lucide-react";
import { useTranslation } from "@/i18n";
import { CHIP, HIDE_WHEN_SHORT } from "./chip";
import Composer from "./Composer";

// One swipeable line on a phone, so the conversation keeps its height; they wrap from tablet width.
const FOLLOW_UP_ROW = "flex gap-2 pb-2 overflow-x-auto sm:flex-wrap ![scrollbar-width:none] [&::-webkit-scrollbar]:!hidden";

interface ChatFooterProps {
  busy: boolean;
  exhausted: boolean;
  followUps: string[];
  onAsk: (text: string) => void;
  onRecharge: () => void;
}

export default function ChatFooter({ busy, exhausted, followUps, onAsk, onRecharge }: ChatFooterProps) {
  const { t } = useTranslation();
  return (
    <>
      {exhausted && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-3 mb-2 text-xs text-gray-700 dark:text-gray-200 shrink-0">
          <span className="flex items-center gap-2 min-w-0">
            <AlertTriangle size={16} className="text-gray-500 dark:text-gray-400 shrink-0" />
            {t.crm.credits.exhaustedToast}
          </span>
          <button type="button" onClick={onRecharge} className="btn-primary inline-flex items-center gap-1.5 min-h-11 sm:min-h-0 shrink-0">
            <Zap size={16} />
            {t.crm.credits.recharge}
          </button>
        </div>
      )}

      <div className="shrink-0 pt-3 border-t border-gray-200 dark:border-gray-800">
        <div className="mx-auto w-full max-w-3xl">
          {followUps.length > 0 && (
            <div className={`${FOLLOW_UP_ROW} ${HIDE_WHEN_SHORT}`}>
              {followUps.map((text) => (
                <button key={text} type="button" onClick={() => onAsk(text)} className={`${CHIP} shrink-0 whitespace-nowrap`}>
                  {text}
                </button>
              ))}
            </div>
          )}
          <Composer busy={busy} exhausted={exhausted} onSend={onAsk} />
          <p className={`text-xs text-gray-400 dark:text-gray-500 mt-1.5 text-center ${HIDE_WHEN_SHORT}`}>{t.crm.assistant.chat.footerText}</p>
        </div>
      </div>
    </>
  );
}
