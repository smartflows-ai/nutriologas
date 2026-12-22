"use client";
// src/components/admin/whatsapp/ChatRow.tsx
// One row of the chat list: avatar with its per-person badges, name and time, the help line, the preview and the
// unread count. Three lines at most (ui-tenant.md, "Status in lists and rows").
import { BotOff, MessageCircle, Trash2, User, UserCheck } from "lucide-react";
import ReactMarkdown from "react-markdown";
import { useTranslation } from "@/i18n";
import { listTimeLabelOf } from "@/lib/chat-day-labels";
import { customerWroteAgain, helpTone, needsHelp } from "@/lib/help-view";
import { UnreadBadge } from "@/components/admin/whatsapp/ChatMarkers";
import HelpRowBadge from "@/components/admin/whatsapp/HelpRowBadge";
import { HELP_BAR_CLASS, HELP_COUNT_CLASS } from "@/components/admin/whatsapp/helpTone";
import { parseWhatsAppToMarkdown } from "@/components/admin/whatsapp/chat-text";
import { PRIMARY_EDGE } from "@/components/admin/whatsapp/look";

interface Props {
  chat: any;
  selected: boolean;
  viewerId: string;
  now: Date;
  zone: string;
  dayWords: { today: string; yesterday: string };
  canDeleteChat: boolean;
  onSelect: (chat: any) => void;
  onDelete: (chat: any) => void;
}

export default function ChatRow({ chat, selected, viewerId, now, zone, dayWords, canDeleteChat, onSelect, onDelete }: Props) {
  const { t, lang } = useTranslation();
  const phone = chat.remoteJid.split("@")[0];
  // A chat with no saved name already shows the number as its name: it is not repeated on the second line.
  const showPhone = !!chat.pushName;
  return (
    <div className="relative group border-b border-gray-100 dark:border-gray-800">
      {needsHelp(chat) && (
        <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 ${HELP_BAR_CLASS[helpTone(chat.helpPriority)]}`} />
      )}
      <button
        onClick={() => onSelect(chat)}
        className={`w-full px-4 py-3 pr-12 flex items-center gap-3 transition-colors text-left ${selected ? 'bg-gray-100 dark:bg-gray-800' : 'hover:bg-gray-50 dark:hover:bg-gray-800/60'}`}
      >
        <div className="relative flex-shrink-0">
          <div className={`w-12 h-12 bg-gray-200 dark:bg-gray-800 rounded-full flex items-center justify-center text-gray-500 dark:text-gray-400 ${selected ? 'bg-white dark:bg-gray-900' : ''}`}>
            <User className="w-6 h-6" />
          </div>
          {customerWroteAgain(chat) && (
            <span title={t.crm.whatsapp.help.wroteAgain} aria-label={t.crm.whatsapp.help.wroteAgain} className={`absolute -top-1 -right-1 w-5 h-5 rounded-full ring-2 ring-white dark:ring-gray-900 flex items-center justify-center ${HELP_COUNT_CLASS.high}`}>
              <MessageCircle size={11} aria-hidden="true" />
            </span>
          )}
          {viewerId && chat.assignedToId === viewerId && (
            <span title={t.crm.whatsapp.help.assignedToYou} aria-label={t.crm.whatsapp.help.assignedToYou} className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full ring-2 ring-white dark:ring-gray-900 bg-primary text-[color:var(--on-primary)] flex items-center justify-center ${PRIMARY_EDGE}`}>
              <UserCheck size={11} aria-hidden="true" />
            </span>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className="flex-1 min-w-0 font-semibold text-gray-900 dark:text-white truncate">{chat.pushName || chat.remoteJid.split('@')[0]}</p>
            {chat.lastMessageAt && (
              <span className={`text-xs shrink-0 ${chat.unreadCount > 0 ? "text-gray-900 dark:text-white font-semibold" : "text-gray-500 dark:text-gray-400"}`}>
                {listTimeLabelOf(chat.lastMessageAt, now, zone, lang, dayWords)}
              </span>
            )}
          </div>
          {/* The second line: the phone number (when the name is not already the number) and, beside it, why the chat needs a
              person or that the bot is paused. The reason cuts with an ellipsis before the number does. */}
          {(showPhone || needsHelp(chat) || chat.botEnabled === false) && (
            <div className="flex items-center gap-1 min-w-0 text-xs text-gray-500 dark:text-gray-400 mb-0.5">
              {showPhone && <span className="shrink-0 tabular-nums">{phone}</span>}
              {showPhone && (needsHelp(chat) || chat.botEnabled === false) && <span className="shrink-0" aria-hidden="true">·</span>}
              {needsHelp(chat) ? (
                <HelpRowBadge
                  inline
                  helpReason={chat.helpReason ?? null}
                  helpPriority={chat.helpPriority ?? 0}
                  helpRequestedAt={chat.helpRequestedAt ?? null}
                  now={now}
                />
              ) : (
                chat.botEnabled === false && (
                  <span className="inline-flex items-center gap-1 min-w-0">
                    <BotOff size={12} className="shrink-0" aria-hidden="true" />
                    <span className="truncate">{t.crm.whatsapp.botBadge}</span>
                  </span>
                )
              )}
            </div>
          )}
          {/* The third line: the preview, and the unread count at its end so the help reason above keeps the full width. */}
          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0 text-sm text-gray-500 dark:text-gray-400 line-clamp-1 break-all">
              <ReactMarkdown
                components={{
                  p: ({node, ...props}) => <span {...props} />,
                  strong: ({node, ...props}) => <strong className="font-semibold text-gray-700 dark:text-gray-200" {...props} />,
                  em: ({node, ...props}) => <em className="italic" {...props} />,
                  br: () => <span className="mx-1 text-gray-300">·</span>,
                  ul: ({node, ...props}) => <span {...props} />,
                  li: ({node, ...props}) => <span className="mr-1" {...props} />
                }}
              >
                {parseWhatsAppToMarkdown(chat.lastMessage || "")}
              </ReactMarkdown>
            </div>
            <UnreadBadge count={chat.unreadCount ?? 0} />
          </div>
        </div>
      </button>
      {canDeleteChat && <button
        onClick={(e) => { e.stopPropagation(); onDelete(chat); }}
        aria-label={t.crm.whatsapp.deleteChat}
        title={t.crm.whatsapp.deleteChat}
        className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full text-gray-600 dark:text-gray-300 hover:text-red-600 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 transition-opacity"
      >
        <Trash2 className="w-4 h-4" />
      </button>}
    </div>
  );
}
