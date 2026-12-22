"use client";
// src/components/admin/whatsapp/ChatMarkers.tsx
// The small marks of the WhatsApp panel (plan importadas-mover-google, W2): the day between messages, the "N unread"
// line, and the new-message badge in the chat list. Theme tokens only; text from i18n (t.crm.whatsapp.*).
import { useTranslation } from "@/i18n";
import { fill } from "@/lib/utils";
import { unreadBadgeText } from "@/lib/chat-unread";
import { PRIMARY_EDGE } from "@/components/admin/whatsapp/look";

/** "Hoy", "Ayer", the weekday or the date, centered between two days of messages. */
export function DaySeparator({ label }: { label: string }) {
  return (
    <div className="flex justify-center py-1" role="separator" aria-label={label}>
      <span className="px-3 py-1 rounded-full text-xs font-medium bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 border border-gray-200 dark:border-gray-800">
        {label}
      </span>
    </div>
  );
}

/** The line above the first message nobody had seen. */
export function UnreadDivider({ count }: { count: number }) {
  const { t } = useTranslation();
  const text = count === 1 ? t.crm.whatsapp.unreadDividerOne : fill(t.crm.whatsapp.unreadDividerMany, { count });
  return (
    <div className="flex items-center gap-3" role="separator" aria-label={text}>
      <span className="flex-1 h-px bg-gray-900/25 dark:bg-white/25" />
      <span className="text-xs font-semibold text-gray-900 dark:text-white">{text}</span>
      <span className="flex-1 h-px bg-gray-900/25 dark:bg-white/25" />
    </div>
  );
}

/** The new-message count of a chat: nothing at 0, "99+" above 99. */
export function UnreadBadge({ count }: { count: number }) {
  const { t } = useTranslation();
  const text = unreadBadgeText(count);
  if (!text) return null;
  const label = count === 1 ? t.crm.whatsapp.unreadBadgeOne : fill(t.crm.whatsapp.unreadBadgeMany, { count });
  return (
    <span
      aria-label={label}
      title={label}
      className={`min-w-5 h-5 px-1.5 rounded-full bg-primary text-[color:var(--on-primary)] text-xs font-semibold flex items-center justify-center shrink-0 ${PRIMARY_EDGE}`}
    >
      {text}
    </span>
  );
}
