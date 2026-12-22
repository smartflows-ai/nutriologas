"use client";
// src/components/admin/whatsapp/ChatDialogs.tsx
// The two windows of the chats screen: the confirmation before a chat is deleted, and the notice that says a save, a
// delete or a toggle worked or failed.
import { Check, RefreshCw, Trash2, X } from "lucide-react";
import { useTranslation } from "@/i18n";

export interface ChatNotice {
  title: string;
  message: string;
  type: "error" | "success";
}

interface DeleteProps {
  chat: any;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeleteChatDialog({ chat, deleting, onCancel, onConfirm }: DeleteProps) {
  const { t } = useTranslation();
  return (
    <div
      className="fixed inset-0 bg-black/40 z-[60] flex items-center justify-center p-4 animate-in fade-in duration-200"
      onClick={() => { if (!deleting) onCancel(); }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-chat-title"
    >
      <div
        className="bg-white dark:bg-gray-900 rounded-xl shadow-lg w-full max-w-sm p-8 text-center border border-gray-100 dark:border-gray-800 animate-in duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto w-16 h-16 rounded-full flex items-center justify-center mb-6 bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 ring-2 ring-red-50 dark:ring-red-900/10">
          <Trash2 size={28} />
        </div>
        <h3 id="delete-chat-title" className="text-xl font-semibold text-gray-900 dark:text-white mb-2">
          {t.crm.whatsapp.modalDeleteTitle}
        </h3>
        <p className="text-gray-500 dark:text-gray-400 text-sm mb-2 leading-relaxed">
          {t.crm.whatsapp.modalDeleteDesc1}{" "}
          <span className="font-semibold text-gray-900 dark:text-white">
            {chat.pushName || chat.remoteJid?.split('@')[0]}
          </span>
        </p>
        <p className="text-gray-400 dark:text-gray-500 text-xs mb-8 leading-relaxed">
          {t.crm.whatsapp.modalDeleteDesc2}
        </p>
        <div className="flex flex-col-reverse sm:flex-row gap-3">
          <button
            disabled={deleting}
            onClick={onCancel}
            className="flex-1 px-6 py-3 text-sm font-semibold text-gray-700 dark:text-gray-200 bg-gray-100 dark:bg-gray-800 rounded-xl hover:bg-gray-200 dark:hover:bg-gray-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {t.crm.whatsapp.cancel}
          </button>
          <button
            disabled={deleting}
            onClick={onConfirm}
            className="flex-1 flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-red-600 rounded-xl hover:bg-red-700 transition-all disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {deleting ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>{t.crm.whatsapp.deleting}</span>
              </>
            ) : (
              <>
                <Trash2 className="w-4 h-4" />
                <span>{t.crm.whatsapp.delete}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export function NoticeDialog({ notice, onClose }: { notice: ChatNotice; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="fixed inset-0 bg-black/40 z-[60] flex items-center justify-center p-4 animate-in fade-in duration-200">
      <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg w-full max-w-sm p-8 text-center border border-gray-100 dark:border-gray-800">
        <div className={`mx-auto w-16 h-16 rounded-full flex items-center justify-center mb-6 ${notice.type === 'error' ? 'bg-red-100 text-red-600' : 'bg-primary text-[color:var(--on-primary)]'}`}>
          {notice.type === 'error' ? <X size={32} /> : <Check size={32} />}
        </div>
        <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">{notice.title}</h3>
        <p className="text-gray-500 text-sm mb-8 leading-relaxed">{notice.message}</p>
        <button
          className="px-6 py-3 w-full text-sm font-semibold text-white bg-gray-900 dark:bg-gray-800 rounded-xl hover:bg-gray-800 dark:hover:bg-gray-700 transition-all "
          onClick={onClose}
        >
          {t.integrationsUi.understood}
        </button>
      </div>
    </div>
  );
}
