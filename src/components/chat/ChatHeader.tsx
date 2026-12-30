"use client";
// src/components/chat/ChatHeader.tsx
import { Bot, SquarePen } from "lucide-react";
import { useTranslation } from "@/i18n";
import { HIDE_WHEN_SHORT } from "./chip";

/** Title of the screen; "new conversation" only when there is something to clear. */
export default function ChatHeader({ tenantName, onReset }: { tenantName: string; onReset?: () => void }) {
  const { t } = useTranslation();
  const a = t.crm.assistant;
  return (
    <header className="flex items-center justify-between gap-3 pb-3 shrink-0">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-white flex items-center gap-2">
          <Bot size={26} className="text-[color:var(--primary-text)] shrink-0" />
          {a.title}
        </h1>
        <p className={`text-sm text-gray-500 dark:text-gray-400 truncate ${HIDE_WHEN_SHORT}`}>
          {a.subtitle} · {tenantName}
        </p>
      </div>
      {onReset && (
        <button
          type="button"
          onClick={onReset}
          aria-label={a.newChat}
          className="inline-flex items-center justify-center gap-2 min-h-11 min-w-11 sm:min-h-9 px-3 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 shrink-0"
        >
          <SquarePen size={16} />
          <span className="hidden sm:inline">{a.newChat}</span>
        </button>
      )}
    </header>
  );
}
