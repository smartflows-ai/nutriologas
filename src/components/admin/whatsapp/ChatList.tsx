"use client";
// src/components/admin/whatsapp/ChatList.tsx
// The list pane of the chats tab: the search with refresh and sound on its row, the filters in one row that scrolls sideways
// and the rows, one page at a time (the next page is added when the list reaches its end). 340 to 400 px wide from md (#250). The order is decided before it gets here (src/lib/chat-order.ts).
import type { Dispatch, SetStateAction } from "react";
import { RefreshCw, Search } from "lucide-react";
import { useTranslation } from "@/i18n";
import { nextVisibleCount } from "@/lib/chat-list-view";
import { needsHelp } from "@/lib/help-view";
import FilterChip from "@/components/ui/FilterChip";
import { SoundToggle } from "@/components/admin/whatsapp/SoundToggle";
import type { useNewMessageSound } from "@/components/admin/whatsapp/useNewMessageSound";
import ChatRow from "@/components/admin/whatsapp/ChatRow";

export type HelpFilter = "all" | "needHelp" | "mine";

interface Props {
  chats: any[];
  listedChats: any[];
  selectedChat: any;
  chatListCollapsed: boolean;
  helpFilter: HelpFilter;
  setHelpFilter: (filter: HelpFilter) => void;
  chatQuery: string;
  setChatQuery: (query: string) => void;
  visibleChatCount: number;
  setVisibleChatCount: Dispatch<SetStateAction<number>>;
  viewerId: string;
  now: Date;
  zone: string;
  dayWords: { today: string; yesterday: string };
  sound: ReturnType<typeof useNewMessageSound>;
  canDeleteChat: boolean;
  onRefresh: () => void;
  onSelect: (chat: any) => void;
  onDelete: (chat: any) => void;
}

export default function ChatList({
  chats, listedChats, selectedChat, chatListCollapsed, helpFilter, setHelpFilter, chatQuery, setChatQuery,
  visibleChatCount, setVisibleChatCount, viewerId, now, zone, dayWords, sound, canDeleteChat, onRefresh, onSelect, onDelete,
}: Props) {
  const { t } = useTranslation();
  return (
    <div className={`w-full md:w-[clamp(340px,26vw,400px)] bg-white dark:bg-gray-900 md:border-r border-gray-200 dark:border-gray-800 flex-col flex-shrink-0
      ${chatListCollapsed ? (selectedChat ? 'hidden' : 'flex md:hidden') : selectedChat ? 'hidden md:flex' : 'flex'}
    `}>
      <div className="px-2 md:px-3 py-2 border-b border-gray-100 dark:border-gray-800 flex items-center gap-1">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" aria-hidden="true" />
          <input
            type="search"
            value={chatQuery}
            onChange={(e) => setChatQuery(e.target.value)}
            placeholder={t.crm.whatsapp.searchChats}
            aria-label={t.crm.whatsapp.searchChats}
            className="w-full rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 pl-8 pr-3 py-2 sm:py-1.5 text-base sm:text-xs text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>
        <button
          type="button"
          onClick={onRefresh}
          aria-label={t.crm.whatsapp.updateList}
          title={t.crm.whatsapp.updateList}
          className="shrink-0 min-h-11 min-w-11 sm:min-h-0 sm:min-w-0 p-1.5 flex items-center justify-center rounded-full text-gray-500 dark:text-gray-400 hover:text-primary hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
        >
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
        </button>
        <SoundToggle sound={sound} />
      </div>
      <div className="px-2 md:px-3 py-1.5 border-b border-gray-100 dark:border-gray-800 flex flex-nowrap overflow-x-auto gap-1.5 ![scrollbar-width:none] [&::-webkit-scrollbar]:!hidden">
        <FilterChip active={helpFilter === "all"} onClick={() => setHelpFilter("all")}>
          {t.crm.whatsapp.help.filterAll}
        </FilterChip>
        <FilterChip active={helpFilter === "needHelp"} onClick={() => setHelpFilter("needHelp")}>
          {t.crm.whatsapp.help.filterNeedHelp} ({chats.filter(needsHelp).length})
        </FilterChip>
        <FilterChip active={helpFilter === "mine"} onClick={() => setHelpFilter("mine")}>
          {t.crm.whatsapp.help.filterMine} ({chats.filter((c) => viewerId && c.assignedToId === viewerId).length})
        </FilterChip>
      </div>
      <div
        className="flex-1 overflow-y-auto"
        onScroll={(e) => {
          const el = e.currentTarget;
          if (el.scrollTop + el.clientHeight >= el.scrollHeight - 80) {
            setVisibleChatCount((n) => nextVisibleCount(n, listedChats.length));
          }
        }}
      >
        {chats.length === 0 ? (
          <div className="p-8 text-center text-gray-400 text-sm">{t.crm.whatsapp.noChats}</div>
        ) : listedChats.length === 0 ? (
          <div className="p-8 text-center text-gray-400 text-sm">{t.crm.whatsapp.noChatsMatch}</div>
        ) : (
          listedChats.slice(0, visibleChatCount).map(chat => (
            <ChatRow
              key={chat.id}
              chat={chat}
              selected={selectedChat?.id === chat.id}
              viewerId={viewerId}
              now={now}
              zone={zone}
              dayWords={dayWords}
              canDeleteChat={canDeleteChat}
              onSelect={onSelect}
              onDelete={onDelete}
            />
          ))
        )}
      </div>
    </div>
  );
}
