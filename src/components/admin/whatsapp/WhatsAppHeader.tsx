"use client";
// src/components/admin/whatsapp/WhatsAppHeader.tsx
// The title of the WhatsApp screen, the connected line and the row of tabs. From md up they share ONE row that always spans
// the full width, so it does not jump between tabs (#250, owner 2026-12-22). On a phone the title sits beside the panel's
// menu button and the tabs share the width on their own row; with a chat open the whole block hides (hiddenOnPhone).
import { Check, MessageSquare, PanelLeftClose, PanelLeftOpen, PenLine, Settings } from "lucide-react";
import { useTranslation } from "@/i18n";

export type WhatsAppTab = "chats" | "confirmations" | "settings" | "messages";

interface Props {
  /** The connected line's number, when the connection reports one. */
  phone: string | null | undefined;
  activeTab: WhatsAppTab;
  onSelectTab: (tab: WhatsAppTab) => void;
  chatListCollapsed: boolean;
  onToggleList: () => void;
  /** A phone with a chat open uses the whole screen: the title and the tabs hide until the list comes back. */
  hiddenOnPhone?: boolean;
}

export default function WhatsAppHeader({ phone, activeTab, onSelectTab, chatListCollapsed, onToggleList, hiddenOnPhone }: Props) {
  const { t } = useTranslation();
  return (
    <div className={`shrink-0 mb-2 md:mb-3 flex flex-col gap-1.5 md:flex-row md:flex-wrap md:items-center md:gap-x-5 md:gap-y-1.5 min-w-0 ${hiddenOnPhone ? "max-md:hidden" : ""}`}>
      <div className="min-w-0 max-md:pl-[60px] max-md:min-h-[52px] flex flex-col justify-center md:flex-row md:items-center md:gap-3 md:shrink-0">
        <h1 className="text-lg md:text-xl font-semibold text-gray-900 dark:text-white flex items-center gap-2.5">
          <MessageSquare className="text-primary shrink-0" size={22} aria-hidden="true" />
          <span className="truncate">{t.crm.whatsapp.title}</span>
        </h1>
        {/* A dot and one word; the line's number shows on hover and screen readers read it. */}
        <p
          className="text-gray-500 dark:text-gray-400 text-xs md:text-sm flex items-center gap-1.5 min-w-0"
          title={phone ? `${t.crm.whatsapp.connected} ${phone}` : undefined}
        >
          <span className="h-2 w-2 rounded-full bg-primary shrink-0" aria-hidden="true" />
          <span className="truncate">{t.crm.whatsapp.connectedNoNumber}</span>
          {phone && <span className="sr-only">{phone}</span>}
        </p>
      </div>

      {/* Tabs on their own row. Phones have no hover, so a tooltip would never show: the four share the width, each icon
          with its short name below (owner, 2026-12-19). From sm, the full name beside the icon. */}
      <div className="min-w-0 md:min-w-max md:max-w-full md:flex-1 grid grid-cols-4 gap-1 sm:flex sm:flex-wrap sm:items-center md:gap-2">
        {([
          { id: "chats", icon: MessageSquare, label: t.crm.whatsapp.tabChats, short: t.crm.whatsapp.tabChatsShort },
          { id: "confirmations", icon: Check, label: t.crm.whatsapp.tabConfirmations, short: t.crm.whatsapp.tabConfirmationsShort },
          { id: "messages", icon: PenLine, label: t.crm.whatsapp.tabMessages, short: t.crm.whatsapp.tabMessagesShort },
          { id: "settings", icon: Settings, label: t.crm.whatsapp.tabSettings, short: t.crm.whatsapp.tabSettingsShort },
        ] as const).map(({ id, icon: Icon, label, short }) => (
          <button
            key={id}
            onClick={() => onSelectTab(id)}
            aria-current={activeTab === id ? "page" : undefined}
            title={label}
            className={`min-w-0 sm:shrink-0 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 min-h-11 md:min-h-9 px-1 sm:px-3 md:px-4 py-1.5 sm:py-2 rounded-lg border text-sm font-medium sm:whitespace-nowrap transition-colors ${activeTab === id ? 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-gray-900 dark:text-white' : 'border-transparent text-gray-600 dark:text-gray-400 hover:bg-white dark:hover:bg-gray-900'}`}
          >
            <Icon className={`w-4 h-4 shrink-0 ${activeTab === id ? "text-primary" : ""}`} aria-hidden="true" />
            <span className="sm:hidden text-[11px] leading-tight max-w-full truncate">{short}</span>
            <span className="hidden sm:inline">{label}</span>
          </button>
        ))}
        {activeTab === "chats" && (
          <button
            onClick={onToggleList}
            aria-label={chatListCollapsed ? t.crm.whatsapp.showList : t.crm.whatsapp.hideList}
            className="hidden md:inline-flex ml-auto p-2 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-white dark:hover:bg-gray-900 transition-colors shrink-0"
            title={chatListCollapsed ? t.crm.whatsapp.showList : t.crm.whatsapp.hideList}
          >
            {chatListCollapsed ? <PanelLeftOpen className="w-4 h-4" aria-hidden="true" /> : <PanelLeftClose className="w-4 h-4" aria-hidden="true" />}
          </button>
        )}
      </div>
    </div>
  );
}
