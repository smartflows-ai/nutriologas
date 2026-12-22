"use client";
// src/components/admin/whatsapp/ChatHeader.tsx
// The bar above an open chat: back button (phones, placed after the room left for the panel's menu button), who it is, "Nueva cita" and the switch that turns the bot on or off
// for this contact. On phones the bot state shows only as the switch's title; every tap target is 44 px there.
import { CalendarPlus, ChevronLeft, User } from "lucide-react";
import { useTranslation } from "@/i18n";
import { PRIMARY_EDGE } from "@/components/admin/whatsapp/look";

interface Props {
  selectedChat: any;
  botOn: boolean;
  botBusy: boolean;
  /** "Nueva cita" is offered only when booking is on and the person may book. */
  canNewVisit: boolean;
  onBack: () => void;
  onNewVisit: () => void;
  onToggleBot: () => void;
}

export default function ChatHeader({ selectedChat, botOn, botBusy, canNewVisit, onBack, onNewVisit, onToggleBot }: Props) {
  const { t } = useTranslation();
  return (
    <div className="max-md:pl-16 pr-2 py-2 md:px-3 md:py-2.5 border-b border-gray-100 dark:border-gray-800 flex items-center gap-1 md:gap-3">
      <button
        onClick={onBack}
        aria-label={t.crm.whatsapp.backToChats}
        className="md:hidden min-h-11 min-w-11 flex items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 shrink-0"
      >
        <ChevronLeft className="w-6 h-6" aria-hidden="true" />
      </button>
      <div className="hidden sm:flex w-10 h-10 bg-gray-200 dark:bg-gray-800 rounded-full items-center justify-center text-gray-700 dark:text-gray-200 shrink-0">
        <User className="w-5 h-5" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <p className="font-semibold text-gray-900 dark:text-white truncate">{selectedChat.pushName || t.whatsappUi.client}</p>
        <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{selectedChat.remoteJid.split('@')[0]}</p>
      </div>
      <div className="ml-auto flex items-center gap-2 md:gap-3 shrink-0">
        {canNewVisit && (
          <button
            type="button"
            onClick={onNewVisit}
            aria-label={t.agenda.newAppointment}
            className="btn-secondary inline-flex items-center justify-center gap-1.5 min-h-11 min-w-11 sm:min-h-0 sm:min-w-0 text-sm"
          >
            <CalendarPlus size={16} aria-hidden="true" />
            <span className="hidden sm:inline">{t.agenda.newAppointment}</span>
          </button>
        )}
        <span className="hidden sm:inline text-xs text-gray-500 dark:text-gray-400">{botOn ? t.crm.whatsapp.botOnState : t.crm.whatsapp.botOffState}</span>
        <button
          type="button"
          role="switch"
          aria-checked={botOn}
          aria-label={t.crm.whatsapp.botToggleLabel}
          title={botOn ? t.crm.whatsapp.botOnState : t.crm.whatsapp.botOffState}
          onClick={onToggleBot}
          disabled={botBusy}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${botOn ? `bg-primary ${PRIMARY_EDGE}` : 'bg-gray-300 dark:bg-gray-700'}`}
        >
          <span className={`inline-block h-5 w-5 rounded-full bg-white transition-transform ${botOn ? 'translate-x-5' : 'translate-x-0.5'}`} />
        </button>
      </div>
    </div>
  );
}
