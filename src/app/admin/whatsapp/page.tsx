"use client";

import { useState, useEffect, useRef, useCallback, Fragment, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { MessageSquare, Settings, Send, User, Bot, BotOff, Bell, BellOff, RefreshCw, ChevronLeft, X, Check, PanelLeftClose, PanelLeftOpen, Trash2, Lightbulb, UserCheck, MessageCircle, CalendarPlus, Search, Clock, AlertTriangle, PenLine } from "lucide-react";
import { uniqueById, visibleMessages } from "@/lib/chat-pending-messages";
import { CHAT_PAGE_SIZE, matchesChatQuery, nextVisibleCount } from "@/lib/chat-list-view";
import AppointmentFormPanel from "@/components/admin/appointments/AppointmentFormPanel";
import { visitPrefillFromChat, type VisitPrefill } from "@/lib/chat-appointment";
import { localeFor } from "@/lib/utils";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useTranslation } from "@/i18n";
import { DaySeparator, UnreadBadge, UnreadDivider } from "@/components/admin/whatsapp/ChatMarkers";
import { useChatRead } from "@/components/admin/whatsapp/useChatRead";
import { useNewMessageSound } from "@/components/admin/whatsapp/useNewMessageSound";
import { SoundToggle } from "@/components/admin/whatsapp/SoundToggle";
import { dayLabelOf, dayStartIndexes, listTimeLabelOf } from "@/lib/chat-day-labels";
import { unreadDividerIndex } from "@/lib/chat-unread";
import { DEFAULT_TIME_ZONE } from "@/lib/clinic-time";
import { MediaBubble } from "@/components/admin/whatsapp/media/MediaBubble";
import { bubbleTextOf } from "@/components/admin/whatsapp/media/media-view";
import { translateApiError } from "@/i18n/validation";
import PendingConfirmations from "@/components/admin/PendingConfirmations";
import MessagesTab from "@/components/admin/whatsapp/messages/MessagesTab";
import WhatsAppRiskCard from "@/components/admin/WhatsAppRiskCard";
import { useCan, useCanOpen, useTenantMeta } from "@/components/admin/TenantMeta";
import { toast } from "@/hooks/useToast";
import { toast as agendaToast } from "sonner";
import FilterChip from "@/components/ui/FilterChip";
import HelpRowBadge from "@/components/admin/whatsapp/HelpRowBadge";
import HelpBanner, { type HelpAssistant } from "@/components/admin/whatsapp/HelpBanner";
import HelpSettingsCard from "@/components/admin/whatsapp/HelpSettingsCard";
import { HELP_BAR_CLASS, HELP_COUNT_CLASS, HELP_TEXT_CLASS } from "@/components/admin/whatsapp/helpTone";
import { customerWroteAgain, helpTone, needsHelp } from "@/lib/help-view";
import { pausesBot, isHelpReason } from "@/lib/help-reasons";

// WhatsApp text formatting normalizer to Standard Markdown
const parseWhatsAppToMarkdown = (text: string) => {
  if (!text) return "";
  let md = text;
  // Convert *bold* (WhatsApp) to **bold** (Markdown), ignore already **bold**
  md = md.replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '**$1**');
  // Convert _italic_ to *italic*
  md = md.replace(/(?<!\_)\_(?!\_)(.+?)(?<!\_)\_(?!\_)/g, '*$1*');
  // Convert ~strikethrough~ to ~~strikethrough~~
  md = md.replace(/(?<!\~)\~(?!\~)(.+?)(?<!\~)\~(?!\~)/g, '~~$1~~');
  return md;
};

// The page reads the ?chat= link with useSearchParams, which needs a Suspense boundary in the App Router.
export default function WhatsAppPage() {
  return (
    <Suspense fallback={null}>
      <WhatsAppPageContent />
    </Suspense>
  );
}

function WhatsAppPageContent() {
  const { t, lang } = useTranslation();
  // "Agendar cita" from the chat: the same form as Citas, opened over the conversation.
  const { isBookingEnabled } = useTenantMeta();
  const canBook = useCan("appointments.book");
  const canOverbook = useCan("appointments.overbook");
  const [visitPrefill, setVisitPrefill] = useState<VisitPrefill | null>(null);
  // Deleting a chat is ADMIN only (src/lib/permissions.ts); the API answers 403 to anyone else.
  const canDeleteChat = useCan("whatsapp.chats.delete");
  // The App Store (connect WhatsApp) is ADMIN only.
  const canOpenApps = useCanOpen("/admin/apps");
  // Assigning a chat to an assistant is owner only (the same permission as managing the team).
  const canAssignHelpChats = useCan("users.manage");
  const [activeTab, setActiveTab] = useState<"chats" | "confirmations" | "settings" | "messages">("chats");
  const [selectedChat, setSelectedChat] = useState<any>(null);
  const [chats, setChats] = useState<any[]>([]);
  // The new-message sound (plan §D): every chats answer from the server is checked; the first one is the baseline.
  const sound = useNewMessageSound();
  // The business's time zone: "Hoy", "Ayer" and the times are read on its clock, the same for the whole team (W2).
  const [zone, setZone] = useState<string>(DEFAULT_TIME_ZONE);
  const [messages, setMessages] = useState<any[]>([]);
  // Sending or failed bubbles, for every chat: they stay when the owner switches chat and comes back.
  const [unsentMessages, setUnsentMessages] = useState<any[]>([]);
  // The chat on screen, read by late answers so they never overwrite another chat.
  const openChatIdRef = useRef<string | undefined>(undefined);
  const [config, setConfig] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [chatListCollapsed, setChatListCollapsed] = useState(false);
  const [notificationState, setNotificationState] = useState<{ title: string; message: string; type: "error" | "success" } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ chat: any } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [botBusy, setBotBusy] = useState(false);
  const [draft, setDraft] = useState("");
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const botOn = selectedChat?.botEnabled !== false;
  // Chats that need a person (HITL): filter, the owner's list of assistants, and a clock for the waiting times.
  const [helpFilter, setHelpFilter] = useState<"all" | "needHelp" | "mine">("all");
  // The person looking at the list (from the server): the chats in their charge are marked and filterable.
  const [viewerId, setViewerId] = useState<string>("");
  // A notice link (?chat=ID) opens that chat. The page stays mounted when the link is clicked from the same screen, so the
  // effect follows the link itself (the whole query), not only the first load.
  const search = useSearchParams();
  const chatParam = search.get("chat");
  const linkKey = search.toString();
  const openedLink = useRef<string | null>(null);
  useEffect(() => {
    if (!chatParam || chats.length === 0 || openedLink.current === linkKey) return;
    const found = chats.find((c) => c.id === chatParam);
    if (!found) return;
    openedLink.current = linkKey;
    setActiveTab("chats");
    setSelectedChat(found);
  }, [chats, chatParam, linkKey]);
  const [assistants, setAssistants] = useState<HelpAssistant[]>([]);
  const [helpBusy, setHelpBusy] = useState(false);
  // Bringing messages back after an opt-out is the patient's new consent: a person ticks this before the button works.
  const [reactivateChecked, setReactivateChecked] = useState(false);
  const [now, setNow] = useState(() => new Date());
  // The list: a search over the loaded chats (name or number), and one page of rows at a time. The next page is added
  // when the list reaches its end; a new filter or search starts again from the first page.
  const [chatQuery, setChatQuery] = useState("");
  const [visibleChatCount, setVisibleChatCount] = useState(CHAT_PAGE_SIZE);
  useEffect(() => { setVisibleChatCount(CHAT_PAGE_SIZE); }, [helpFilter, chatQuery]);
  const listedChats = chats
    .filter((chat) => helpFilter === "all" || (helpFilter === "needHelp" ? needsHelp(chat) : !!viewerId && chat.assignedToId === viewerId))
    .filter((chat) => matchesChatQuery(chat, chatQuery));
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  // A draft belongs to one chat.
  useEffect(() => {
    setDraft("");
  }, [selectedChat?.id]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const isAtBottomRef = useRef(true);
  const prevMessagesLengthRef = useRef(0);

  useEffect(() => {
    fetchData();
  }, []);

  // Keep the chat list (and the open chat's bot state) current without a manual refresh.
  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const res = await fetch("/api/apps/whatsapp/chats");
        if (!res.ok) return;
        const data = await res.json();
        const fresh: any[] = data.chats || [];
        sound.onChats(fresh);
        setChats(fresh);
        if (data.timeZone) setZone(data.timeZone);
        setAssistants(data.assistants || []);
        setViewerId(data.viewerId || "");
        setSelectedChat((prev: any) => (prev ? fresh.find((c) => c.id === prev.id) ?? prev : prev));
      } catch (error) {
        console.error("Error refreshing chats:", error);
      }
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  // Keyed by the chat id, not the chat object: the chat list refresh (every 5 s) replaces the object with a new
  // one, and depending on the object reset the scroll state and jumped the reader back to the bottom.
  const selectedChatId: string | undefined = selectedChat?.id;
  openChatIdRef.current = selectedChatId;
  useEffect(() => {
    if (selectedChatId) {
      // Reset scroll state only when switching to another chat
      prevMessagesLengthRef.current = 0;
      isAtBottomRef.current = true;
      fetchMessages(selectedChatId);
      const interval = setInterval(() => fetchMessages(selectedChatId), 5000);
      return () => clearInterval(interval);
    }
  }, [selectedChatId]);

  const shownMessages = visibleMessages(messages, unsentMessages, selectedChatId ?? "");
  // Opening a chat on a visible page marks it read for the team; the count it had draws the "N unread" line (W2).
  const clearUnread = useCallback((chatId: string) => {
    setChats((prev) => prev.map((c) => (c.id === chatId ? { ...c, unreadCount: 0 } : c)));
  }, []);
  const { dividerCount } = useChatRead(selectedChatId, selectedChat?.unreadCount ?? 0, clearUnread);
  const dividerAt = unreadDividerIndex(shownMessages, dividerCount);
  const dayStarts = dayStartIndexes(shownMessages, zone);
  const dayWords = { today: t.crm.whatsapp.dayToday, yesterday: t.crm.whatsapp.dayYesterday };

  useEffect(() => {
    const isFirstLoad = prevMessagesLengthRef.current === 0 && shownMessages.length > 0;
    const hasNewMessages = shownMessages.length > prevMessagesLengthRef.current;

    if (isFirstLoad) {
      // First load: jump instantly to bottom without animation
      messagesEndRef.current?.scrollIntoView({ behavior: "instant" as ScrollBehavior });
    } else if (hasNewMessages && isAtBottomRef.current) {
      // New message arrived and user was already at the bottom: follow it
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }

    prevMessagesLengthRef.current = shownMessages.length;
  }, [shownMessages]);

  useEffect(() => {
    if (!confirmDelete) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !deleting) setConfirmDelete(null);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [confirmDelete, deleting]);

  const handleMessagesScroll = () => {
    const el = messagesContainerRef.current;
    if (!el) return;
    // Consider "at bottom" if within 80px of the bottom edge
    isAtBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      const [confRes, chatsRes] = await Promise.all([
        fetch("/api/apps/whatsapp/config"),
        fetch("/api/apps/whatsapp/chats")
      ]);
      
      if (confRes.ok) setConfig(await confRes.json());
      if (chatsRes.ok) {
        const data = await chatsRes.json();
        sound.onChats(data.chats || []);
        setChats(data.chats || []);
        if (data.timeZone) setZone(data.timeZone);
        setAssistants(data.assistants || []);
        setViewerId(data.viewerId || "");
        // The open chat follows the list, so a pause from the phone shows in the header too.
        setSelectedChat((prev: any) => (prev ? (data.chats || []).find((c: any) => c.id === prev.id) ?? prev : prev));
      }
    } catch (error) {
      console.error("Error fetching data:", error);
    } finally {
      setLoading(false);
    }
  };

  const fetchMessages = async (chatId: string) => {
    try {
      const res = await fetch(`/api/apps/whatsapp/messages?chatId=${chatId}`);
      if (res.ok) {
        const data = await res.json();
        if (openChatIdRef.current === chatId) setMessages(data.messages || []);
      }
    } catch (error) {
      console.error("Error fetching messages:", error);
    }
  };

  // Applies a chat update (flags, last message) to the list and to the open chat.
  const mergeChatState = (update: { id: string } & Record<string, any>) => {
    setChats(prev => prev.map(c => (c.id === update.id ? { ...c, ...update } : c)));
    setSelectedChat((prev: any) => (prev?.id === update.id ? { ...prev, ...update } : prev));
  };

  const showError = (code: string | undefined) => {
    setNotificationState({
      title: t.whatsappUi.errorTitle,
      message: translateApiError(t, code) || t.whatsappUi.errorTitle,
      type: "error",
    });
  };

  const toggleBot = async () => {
    if (!selectedChat) return;
    setBotBusy(true);
    try {
      const res = await fetch(`/api/apps/whatsapp/chats/${selectedChat.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ botEnabled: !botOn }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      mergeChatState(data.chat);
    } catch (error: any) {
      showError(error?.message);
    } finally {
      setBotBusy(false);
    }
  };

  // Take, mark handled or assign the open chat. The list is refreshed afterwards so the assistant's name shows.
  const helpAction = async (action: "take" | "resolve" | "assign" | "reactivate", assigneeId?: string | null) => {
    if (!selectedChat || helpBusy) return;
    setHelpBusy(true);
    try {
      const res = await fetch(`/api/apps/whatsapp/chats/${selectedChat.id}/help`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...(action === "assign" ? { assigneeId: assigneeId ?? null } : {}) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      mergeChatState(data.chat);
      if (data.warning === "assignee_no_whatsapp") toast(t.crm.whatsapp.help.assignWarning);
      if (action === "reactivate") {
        setReactivateChecked(false);
        toast(t.crm.whatsapp.help.reactivated);
      }
      const fresh = await fetch("/api/apps/whatsapp/chats");
      if (fresh.ok) {
        const list = await fresh.json();
        sound.onChats(list.chats || []);
        setChats(list.chats || []);
        setAssistants(list.assistants || []);
        setViewerId(list.viewerId || "");
        setSelectedChat((prev: any) => (prev ? (list.chats || []).find((c: any) => c.id === prev.id) ?? prev : prev));
      }
    } catch (error: any) {
      setNotificationState({ title: t.whatsappUi.errorTitle, message: t.crm.whatsapp.help.actionError, type: "error" });
    } finally {
      setHelpBusy(false);
    }
  };

  // Sends one message. The bubble appears at once with a "sending" state (as in WhatsApp Web).
  // On success it is replaced by the saved message; on failure it stays as "failed" with a retry, and no
  // dialog opens: the bubble is the error, next to the message that failed.
  const deliverMessage = async (chatId: string, text: string, tempId: string) => {
    setUnsentMessages(prev => prev.map(m => (m.id === tempId ? { ...m, sendState: "sending" } : m)));
    try {
      const res = await fetch(`/api/apps/whatsapp/chats/${chatId}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setUnsentMessages(prev => prev.filter(m => m.id !== tempId));
      // Another chat gets its saved message when it is opened.
      if (openChatIdRef.current === chatId) setMessages(prev => uniqueById([...prev, data.message]));
      mergeChatState({ ...data.chat, lastMessage: text });
    } catch (error: any) {
      // The same wording the dialogs use, kept on the bubble as a tooltip of the retry.
      const failReason = translateApiError(t, error?.message) || undefined;
      setUnsentMessages(prev => prev.map(m => (m.id === tempId ? { ...m, sendState: "failed", failReason } : m)));
    }
  };

  const sendMessage = () => {
    const text = draft.trim();
    if (!selectedChat || !text) return;
    const tempId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setUnsentMessages(prev => [...prev, { id: tempId, chatId: selectedChat.id, fromMe: true, content: text, timestamp: new Date().toISOString(), sendState: "sending" }]);
    setDraft("");
    composerRef.current?.focus();
    void deliverMessage(selectedChat.id, text, tempId);
  };

  const requestDeleteChat = (chat: any) => {
    setConfirmDelete({ chat });
  };

  const confirmDeleteChat = async () => {
    if (!confirmDelete) return;
    const chat = confirmDelete.chat;
    setDeleting(true);
    try {
      const res = await fetch(`/api/apps/whatsapp/chats/${chat.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete");

      setChats(prev => prev.filter(c => c.id !== chat.id));
      if (selectedChat?.id === chat.id) {
        setSelectedChat(null);
        setMessages([]);
      }
      setConfirmDelete(null);
      setNotificationState({
        title: t.whatsappUi.deletedTitle,
        message: t.crm.whatsapp.modalDeleteDesc2,
        type: "success",
      });
    } catch (error) {
      setConfirmDelete(null);
      setNotificationState({
        title: t.whatsappUi.errorTitle,
        message: t.whatsappUi.deleteError,
        type: "error",
      });
    } finally {
      setDeleting(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/apps/whatsapp/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          waTemperature: config.waTemperature,
          waContext: config.waContext
        }),
      });
      if (res.ok) {
        setNotificationState({
          title: t.whatsappUi.savedTitle,
          message: t.whatsappUi.savedMsg,
          type: "success"
        });
      }
    } catch (error) {
      setNotificationState({
        title: t.whatsappUi.saveErrorTitle,
        message: t.whatsappUi.saveErrorMsg,
        type: "error"
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="p-8 text-center text-gray-500">{t.whatsappUi.loading}</div>;

  if (!config) {
    return (
      <div className="p-8 max-w-2xl mx-auto text-center">
        <div className="bg-white dark:bg-gray-900 rounded-xl p-6 md:p-12 shadow-sm border border-gray-100 dark:border-gray-800">
          <MessageSquare className="w-16 h-16 text-primary mx-auto mb-6 opacity-20" />
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white mb-4">{t.crm.whatsapp.notConnected}</h1>
          <p className="text-gray-600 dark:text-gray-400 mb-8">{t.crm.whatsapp.notConnectedDesc}</p>
          {canOpenApps ? (
            <a href="/admin/apps" className="inline-flex items-center gap-2 bg-primary text-[color:var(--on-primary)] px-6 py-3 rounded-lg font-medium hover:bg-secondary transition-colors">
              {t.crm.whatsapp.goToApps}
            </a>
          ) : (
            <p className="text-sm text-gray-500 dark:text-gray-400">{t.staffUi.contactOwnerConnect}</p>
          )}
        </div>
      </div>
    );
  }

  return (
    // Height: the dynamic viewport (100dvh leaves out a phone browser's bars, so the composer stays on screen) minus the
    // admin frame around it (trial notice, and the taller top padding on phones under the menu button). Browsers without
    // dvh keep the 100vh value. Same page pattern as the other admin screens (owner, 2026-12-19): the title and its gray
    // line sit on the page, the tabs on their own row below, and only the conversations live in a bordered frame.
    <div className="h-[calc(100vh-9.5rem)] supports-[height:100dvh]:h-[calc(100dvh-9.5rem)] md:h-[calc(100vh-8.75rem)] md:supports-[height:100dvh]:h-[calc(100dvh-8.75rem)] min-h-[28rem] flex flex-col">
      <div className="shrink-0 mb-4 md:mb-6 min-w-0">
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-white flex items-center gap-2.5">
          <MessageSquare className="text-primary shrink-0" size={26} aria-hidden="true" />
          <span className="truncate">{t.crm.whatsapp.title}</span>
        </h1>
        <p className="text-gray-500 dark:text-gray-400 text-sm mt-1 flex items-center gap-1.5 min-w-0">
          <span className="h-2 w-2 rounded-full bg-primary shrink-0" aria-hidden="true" />
          <span className="truncate">{config.waPhoneNumber ? `${t.crm.whatsapp.connected} ${config.waPhoneNumber}` : t.crm.whatsapp.connectedNoNumber}</span>
        </p>
      </div>

      {/* Tabs on their own row. Phones have no hover, so a tooltip would never show: the four share the width, each icon
          with its short name below (owner, 2026-12-19). From sm, the full name beside the icon. */}
      <div className="shrink-0 mb-4 grid grid-cols-4 gap-1 sm:flex sm:items-center md:gap-2 sm:-mx-1 sm:px-1 sm:overflow-x-auto scrollbar-slim">
        {([
          { id: "chats", icon: MessageSquare, label: t.crm.whatsapp.tabChats, short: t.crm.whatsapp.tabChatsShort },
          { id: "confirmations", icon: Check, label: t.crm.whatsapp.tabConfirmations, short: t.crm.whatsapp.tabConfirmationsShort },
          { id: "messages", icon: PenLine, label: t.crm.whatsapp.tabMessages, short: t.crm.whatsapp.tabMessagesShort },
          { id: "settings", icon: Settings, label: t.crm.whatsapp.tabSettings, short: t.crm.whatsapp.tabSettingsShort },
        ] as const).map(({ id, icon: Icon, label, short }) => (
          <button
            key={id}
            onClick={() => { setActiveTab(id); if (id === "chats" || id === "confirmations") setSelectedChat(null); }}
            aria-current={activeTab === id ? "page" : undefined}
            title={label}
            className={`min-w-0 sm:shrink-0 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 min-h-11 px-1 sm:px-3 md:px-4 py-1.5 sm:py-2 rounded-lg border text-sm font-medium sm:whitespace-nowrap transition-colors ${activeTab === id ? 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-primary' : 'border-transparent text-gray-600 dark:text-gray-400 hover:bg-white dark:hover:bg-gray-900'}`}
          >
            <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="sm:hidden text-[11px] leading-tight max-w-full truncate">{short}</span>
            <span className="hidden sm:inline">{label}</span>
          </button>
        ))}
        {activeTab === "chats" && (
          <button
            onClick={() => setChatListCollapsed(c => !c)}
            aria-label={chatListCollapsed ? t.crm.whatsapp.showList : t.crm.whatsapp.hideList}
            className="hidden md:inline-flex ml-auto p-2 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-white dark:hover:bg-gray-900 transition-colors shrink-0"
            title={chatListCollapsed ? t.crm.whatsapp.showList : t.crm.whatsapp.hideList}
          >
            {chatListCollapsed ? <PanelLeftOpen className="w-4 h-4" aria-hidden="true" /> : <PanelLeftClose className="w-4 h-4" aria-hidden="true" />}
          </button>
        )}
      </div>

      {/* Every tab fills the same box: the same card (the chats frame, as WhatsAppRiskCard) and a stable scrollbar gutter,
          so the right edge is the same on all four (owner, 2026-12-19). */}
      {activeTab === "chats" ? (
        <div className="flex-1 min-h-0 flex overflow-hidden [scrollbar-gutter:stable]">
        <div className="flex-1 min-w-0 flex overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
          {/* Chat List */}
          <div className={`w-full md:w-80 bg-white dark:bg-gray-900 md:border-r border-gray-200 dark:border-gray-800 flex-col flex-shrink-0
            ${chatListCollapsed ? (selectedChat ? 'hidden' : 'flex md:hidden') : selectedChat ? 'hidden md:flex' : 'flex'}
          `}>
            <div className="px-4 py-2 md:py-3 border-b border-gray-100 dark:border-gray-800 flex items-center gap-2">
              <button onClick={fetchData} className="flex-1 flex items-center justify-center gap-2 min-h-11 sm:min-h-0 text-xs text-gray-500 dark:text-gray-400 hover:text-primary transition-colors">
                <RefreshCw className="w-3 h-3" aria-hidden="true" /> {t.crm.whatsapp.updateList}
              </button>
              <SoundToggle sound={sound} />
            </div>
            <div className="px-4 py-2 border-b border-gray-100 dark:border-gray-800 flex flex-wrap gap-2">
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
            <div className="px-4 py-2 border-b border-gray-100 dark:border-gray-800">
              <div className="relative">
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
                  <div key={chat.id} className="relative group border-b border-gray-100 dark:border-gray-800">
                    {needsHelp(chat) && (
                      <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 ${HELP_BAR_CLASS[helpTone(chat.helpPriority)]}`} />
                    )}
                    <button
                      onClick={() => setSelectedChat(chat)}
                      className={`w-full p-4 pr-12 flex items-center gap-3 transition-colors text-left ${selectedChat?.id === chat.id ? 'bg-gray-100 dark:bg-gray-800' : 'hover:bg-gray-50 dark:hover:bg-gray-800/60'}`}
                    >
                      <div className="relative flex-shrink-0">
                        <div className="w-12 h-12 bg-gray-100 dark:bg-gray-800 rounded-full flex items-center justify-center text-gray-400 dark:text-gray-500">
                          <User className="w-6 h-6" />
                        </div>
                        {customerWroteAgain(chat) && (
                          <span title={t.crm.whatsapp.help.wroteAgain} aria-label={t.crm.whatsapp.help.wroteAgain} className={`absolute -top-1 -right-1 w-5 h-5 rounded-full ring-2 ring-white dark:ring-gray-900 flex items-center justify-center ${HELP_COUNT_CLASS.high}`}>
                            <MessageCircle size={11} aria-hidden="true" />
                          </span>
                        )}
                        {viewerId && chat.assignedToId === viewerId && (
                          <span title={t.crm.whatsapp.help.assignedToYou} aria-label={t.crm.whatsapp.help.assignedToYou} className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full ring-2 ring-white dark:ring-gray-900 bg-primary text-[color:var(--on-primary)] flex items-center justify-center">
                            <UserCheck size={11} aria-hidden="true" />
                          </span>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="flex-1 min-w-0 font-semibold text-gray-900 dark:text-white truncate">{chat.pushName || chat.remoteJid.split('@')[0]}</p>
                          {chat.lastMessageAt && (
                            <span className={`text-xs shrink-0 ${chat.unreadCount > 0 ? "text-primary font-semibold" : "text-gray-500 dark:text-gray-400"}`}>
                              {listTimeLabelOf(chat.lastMessageAt, now, zone, lang, dayWords)}
                            </span>
                          )}
                        </div>
                        {needsHelp(chat) && (
                          <HelpRowBadge
                            helpReason={chat.helpReason ?? null}
                            helpPriority={chat.helpPriority ?? 0}
                            helpRequestedAt={chat.helpRequestedAt ?? null}
                            now={now}
                          />
                        )}
                        {chat.botEnabled === false && !needsHelp(chat) && (
                          <span className="inline-flex items-center gap-1 text-xs text-gray-500 mb-0.5">
                            <BotOff size={12} aria-hidden="true" />
                            {t.crm.whatsapp.botBadge}
                          </span>
                        )}
                        <div className="text-sm text-gray-500 line-clamp-1 break-all">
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
                      </div>
                      <UnreadBadge count={chat.unreadCount ?? 0} />
                    </button>
                    {canDeleteChat && <button
                      onClick={(e) => { e.stopPropagation(); requestDeleteChat(chat); }}
                      aria-label={t.crm.whatsapp.deleteChat}
                      title={t.crm.whatsapp.deleteChat}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full text-gray-600 dark:text-gray-300 hover:text-red-600 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 transition-opacity"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Messages Area */}
          <div className={`flex-1 flex flex-col bg-white dark:bg-gray-900 ${!selectedChat ? 'hidden md:flex items-center justify-center' : 'flex'}`}>
            {selectedChat ? (
              <>
                {/* Chat Header */}
                <div className="px-2 py-2 md:p-4 border-b border-gray-100 dark:border-gray-800 flex items-center gap-2 md:gap-3">
                  <button
                    onClick={() => setSelectedChat(null)}
                    aria-label={t.crm.whatsapp.backToChats}
                    className="md:hidden min-h-11 min-w-11 flex items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 shrink-0"
                  >
                    <ChevronLeft className="w-6 h-6" aria-hidden="true" />
                  </button>
                  <div className="hidden sm:flex w-10 h-10 bg-gray-100 dark:bg-gray-800 rounded-full items-center justify-center text-primary shrink-0">
                    <User className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-900 dark:text-white truncate">{selectedChat.pushName || t.whatsappUi.client}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{selectedChat.remoteJid.split('@')[0]}</p>
                  </div>
                  <div className="ml-auto flex items-center gap-2 md:gap-3 shrink-0">
                    {isBookingEnabled && canBook && (
                      <button
                        type="button"
                        onClick={() => setVisitPrefill(visitPrefillFromChat(selectedChat))}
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
                      onClick={toggleBot}
                      disabled={botBusy}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${botOn ? 'bg-primary' : 'bg-gray-300 dark:bg-gray-700'}`}
                    >
                      <span className={`inline-block h-5 w-5 rounded-full bg-white transition-transform ${botOn ? 'translate-x-5' : 'translate-x-0.5'}`} />
                    </button>
                  </div>
                </div>

                {needsHelp(selectedChat) && (
                  <HelpBanner
                    helpReason={selectedChat.helpReason ?? null}
                    itemName={selectedChat.helpProductName ?? null}
                    helpPriority={selectedChat.helpPriority ?? 0}
                    helpRequestedAt={selectedChat.helpRequestedAt ?? null}
                    wroteAgain={customerWroteAgain(selectedChat)}
                    isTaken={!!selectedChat.helpTakenAt}
                    assignedToId={selectedChat.assignedToId ?? null}
                    assignedToName={selectedChat.assignedTo?.name || selectedChat.assignedTo?.email || null}
                    assistants={assistants}
                    canAssign={canAssignHelpChats}
                    busy={helpBusy}
                    now={now}
                    onTake={() => void helpAction("take")}
                    onResolve={() => void helpAction("resolve")}
                    onAssign={(assigneeId) => void helpAction("assign", assigneeId)}
                  />
                )}

                {/* The patient asked to stop messages (QA 2026-11-20): say what that blocks, and offer the way back. */}
                {selectedChat.optedOutAt && (
                  <div className="border-b border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <span className="inline-flex items-start gap-1.5 text-sm text-gray-700 dark:text-gray-200">
                      <BellOff size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
                      {t.crm.whatsapp.help.optedOutNote}
                    </span>
                    <div className="flex flex-col items-end gap-2">
                      <label className="inline-flex items-start gap-2 text-sm text-gray-700 dark:text-gray-200">
                        <input
                          type="checkbox"
                          checked={reactivateChecked}
                          onChange={(e) => setReactivateChecked(e.target.checked)}
                          disabled={helpBusy}
                          className="check-themed"
                        />
                        {t.crm.whatsapp.help.reactivateCheck}
                      </label>
                      <button
                        type="button"
                        disabled={helpBusy || !reactivateChecked}
                        onClick={() => void helpAction("reactivate")}
                        className={`${reactivateChecked ? "btn-primary" : "btn-secondary"} inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-0 text-sm`}
                      >
                        <Bell size={14} aria-hidden="true" />
                        {t.crm.whatsapp.help.reactivate}
                      </button>
                    </div>
                  </div>
                )}

                {/* Messages List */}
                <div
                  ref={messagesContainerRef}
                  onScroll={handleMessagesScroll}
                  className="flex-1 overflow-y-auto scrollbar-slim px-3 py-4 md:p-6 space-y-3 md:space-y-4 bg-gray-50 dark:bg-gray-950"
                >
                  {shownMessages.map((msg, i) => (
                    <Fragment key={msg.id || i}>
                    {dayStarts.has(i) && <DaySeparator label={dayLabelOf(msg.timestamp, now, zone, lang, dayWords)} />}
                    {i === dividerAt && <UnreadDivider count={dividerCount} />}
                    <div className={`flex ${msg.fromMe ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[85%] md:max-w-[75%] px-4 py-2 rounded-xl text-sm shadow-sm ${msg.fromMe ? 'bg-primary text-[color:var(--on-primary)] rounded-tr-none' : 'bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 rounded-tl-none border border-gray-100 dark:border-gray-800'}`}>
                        {msg.media && <MediaBubble media={msg.media} onChanged={() => selectedChat && void fetchMessages(selectedChat.id)} />}
                        {/* With a file, its caption shows and the marker ("[Imagen]") never does (#182, bubbleTextOf). */}
                        {bubbleTextOf(msg.content, msg.media ?? null) !== null && (
                        <div className="prose-chat break-words">
                          <ReactMarkdown 
                            remarkPlugins={[remarkGfm]}
                            components={{
                              p: ({node, ...props}) => <p className="whitespace-pre-wrap mb-1 last:mb-0 leading-relaxed" {...props} />,
                              a: ({node, ...props}) => <a className="underline font-medium hover:opacity-80 break-all" target="_blank" rel="noopener noreferrer" {...props} />,
                              strong: ({node, ...props}) => <strong className="font-semibold" {...props} />,
                              em: ({node, ...props}) => <em className="italic" {...props} />,
                              del: ({node, ...props}) => <del className="line-through opacity-70" {...props} />,
                              ul: ({node, ...props}) => <ul className="list-disc pl-4 my-1 space-y-1" {...props} />,
                              ol: ({node, ...props}) => <ol className="list-decimal pl-4 my-1 space-y-1" {...props} />,
                              li: ({node, ...props}) => <li className="pl-1" {...props} />,
                              code: ({node, inline, ...props}: any) => inline 
                                ? <code className="bg-black/10 rounded px-1.5 py-0.5 text-xs font-mono" {...props} />
                                : <pre className="bg-black/10 p-3 rounded-xl text-xs overflow-x-auto my-2"><code className="font-mono" {...props} /></pre>
                            }}
                          >
                            {parseWhatsAppToMarkdown(bubbleTextOf(msg.content, msg.media ?? null) ?? "")}
                          </ReactMarkdown>
                        </div>
                        )}
                        <p role={msg.sendState === "failed" ? "alert" : undefined} className={`text-xs mt-1 text-right ${msg.fromMe ? 'text-[color:var(--on-primary)] opacity-80' : 'text-gray-400'}`}>
                          {new Date(msg.timestamp).toLocaleTimeString(localeFor(lang), { hour: '2-digit', minute: '2-digit', timeZone: zone })}
                          {msg.sendState === "sending" && (
                            <span className="inline-flex items-center gap-1 ml-2"><Clock size={12} aria-hidden="true" />{t.crm.whatsapp.sendingMessage}</span>
                          )}
                          {msg.sendState === "failed" && (
                            <button
                              type="button"
                              onClick={() => selectedChat && void deliverMessage(selectedChat.id, msg.content, msg.id)}
                              title={msg.failReason}
                              className="inline-flex items-center gap-1 ml-2 underline font-medium"
                            >
                              <AlertTriangle size={12} aria-hidden="true" />{t.crm.whatsapp.sendFailed}
                            </button>
                          )}
                        </p>
                      </div>
                    </div>
                    </Fragment>
                  ))}
                  <div ref={messagesEndRef} />
                </div>
                
                {/* Composer: the owner can write to the contact; sending pauses the bot */}
                <div className="p-2 md:p-3 bg-gray-50 dark:bg-gray-950 border-t border-gray-100 dark:border-gray-800 space-y-2">
                  {!botOn && (
                    <div className="flex items-center justify-between gap-3 text-xs text-gray-500 dark:text-gray-400">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <BotOff size={12} className="shrink-0" aria-hidden="true" />
                        {selectedChat.botPausedReason === "opted_out"
                          ? t.crm.whatsapp.help.reason.optedOut
                          : selectedChat.botPausedReason === "owner_reply"
                          ? t.crm.whatsapp.botPausedByOwner
                          : selectedChat.botPausedReason === "taken"
                            ? t.crm.whatsapp.help.pausedByTake
                            : isHelpReason(selectedChat.botPausedReason) && pausesBot(selectedChat.botPausedReason)
                            ? t.crm.whatsapp.help.pausedForPerson
                            : t.crm.whatsapp.botPausedManual}
                      </span>
                      {/* An opt-out comes back only through "Reactivar mensajes" (above), never by turning the bot on. */}
                      {selectedChat.botPausedReason !== "opted_out" && (
                        <button
                          type="button"
                          onClick={toggleBot}
                          disabled={botBusy}
                          className="shrink-0 min-h-11 sm:min-h-0 text-primary underline underline-offset-2 disabled:opacity-50"
                        >
                          {t.crm.whatsapp.resumeBot}
                        </button>
                      )}
                    </div>
                  )}
                  <form onSubmit={(e) => { e.preventDefault(); sendMessage(); }} className="flex items-end gap-2">
                    <textarea
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          sendMessage();
                        }
                      }}
                      rows={1}
                      maxLength={4096}
                      ref={composerRef}
                      placeholder={t.crm.whatsapp.composerPlaceholder}
                      aria-label={t.crm.whatsapp.composerPlaceholder}
                      className="flex-1 resize-none rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-3 py-2.5 sm:py-2 text-base sm:text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-60"
                    />
                    <button
                      type="submit"
                      disabled={!draft.trim()}
                      aria-label={t.crm.whatsapp.sendMessage}
                      title={t.crm.whatsapp.sendMessage}
                      className="shrink-0 min-h-11 min-w-11 sm:min-h-0 sm:min-w-0 p-2.5 flex items-center justify-center rounded-lg bg-primary text-[color:var(--on-primary)] hover:opacity-90 transition-opacity disabled:opacity-50"
                    >
                      <Send className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </form>
                  <p className="hidden sm:block text-[11px] text-gray-500 dark:text-gray-400">{t.crm.whatsapp.composerHint}</p>
                </div>
              </>
            ) : (
              <div className="text-center p-12">
                <MessageSquare className="w-12 h-12 text-gray-300 dark:text-gray-700 mx-auto mb-4" aria-hidden="true" />
                <p className="text-gray-500 dark:text-gray-400 text-sm">{t.crm.whatsapp.selectChat}</p>
              </div>
            )}
          </div>
        </div>
        </div>
      ) : activeTab === "confirmations" ? (
        <div className="flex-1 min-h-0 overflow-y-auto scrollbar-slim [scrollbar-gutter:stable]">
          <div className="w-full">
            <PendingConfirmations />
          </div>
        </div>
      ) : activeTab === "messages" ? (
        // Wide screens: the frame does not scroll; each column of the tab scrolls on its own (owner, 2026-12-19).
        <div className="flex-1 min-h-0 overflow-y-auto scrollbar-slim [scrollbar-gutter:stable] lg:overflow-hidden">
          <div className="w-full lg:h-full">
            <MessagesTab />
          </div>
        </div>
      ) : (
        /* Settings Tab */
        <div className="flex-1 min-h-0 overflow-y-auto scrollbar-slim [scrollbar-gutter:stable]">
          <div className="w-full">
          <form onSubmit={handleSaveConfig} className="bg-white dark:bg-gray-900 p-4 sm:p-5 md:p-6 rounded-xl border border-gray-200 dark:border-gray-800 space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Left Side: Parameters */}
              <div className="space-y-8">
                <div>
                  <h3 className="text-base font-semibold text-gray-900 dark:text-white flex items-center gap-2 mb-1">
                    <RefreshCw size={18} className="text-primary shrink-0" aria-hidden="true" /> {t.crm.whatsapp.settingsTitle}
                  </h3>
                  <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400 mb-5">{t.crm.whatsapp.settingsDesc}</p>
                  
                  <div className="bg-gray-50 dark:bg-gray-950 p-5 rounded-xl border border-gray-200 dark:border-gray-800">
                    <div className="flex items-center justify-between mb-6">
                      <label className="text-sm font-semibold text-gray-700 dark:text-gray-300">{t.crm.whatsapp.tempLabel}</label>
                      <span className="border border-primary text-primary px-3 py-1 rounded-full text-xs font-semibold">
                        {config.waTemperature}
                      </span>
                    </div>
                    <input 
                      type="range" min="0" max="1" step="0.1" 
                      value={config.waTemperature}
                      onChange={(e) => setConfig({ ...config, waTemperature: parseFloat(e.target.value) })}
                      className="w-full h-2 bg-gray-200 dark:bg-gray-800 rounded-lg appearance-none cursor-pointer accent-primary mb-2"
                    />
                    <div className="flex justify-between text-xs text-gray-400 font-semibold ">
                      <span>{t.crm.whatsapp.conservative}</span>
                      <span>{t.crm.whatsapp.creative}</span>
                    </div>
                  </div>
                </div>

                <div className="p-5 bg-gray-50 dark:bg-gray-950 rounded-xl border border-gray-200 dark:border-gray-800">
                  <h4 className="text-sm font-semibold text-primary dark:text-primary flex items-center gap-2 mb-2">
                    <Lightbulb size={16} className="text-primary" aria-hidden="true" />
                    <span>{t.crm.whatsapp.tipTitle}</span>
                  </h4>
                  <p className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed">
                    {t.crm.whatsapp.tipDesc}
                  </p>
                </div>
              </div>

              {/* Right Side: Identity */}
              <div className="space-y-6">
                <div>
                  <h3 className="text-base font-semibold text-gray-900 dark:text-white flex items-center gap-2 mb-1">
                    <Bot size={18} className="text-primary shrink-0" aria-hidden="true" /> {t.crm.whatsapp.identityTitle}
                  </h3>
                  <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400 mb-5">{t.crm.whatsapp.identityDesc}</p>
                  
                  <textarea 
                    className="w-full h-64 p-4 bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-xl focus:ring-4 focus:ring-primary/10 focus:border-primary outline-none text-gray-700 dark:text-gray-200 font-mono text-sm shadow-inner transition-all"
                    placeholder={t.crm.whatsapp.identityPlaceholder}
                    value={config.waContext || ""}
                    onChange={(e) => setConfig({ ...config, waContext: e.target.value })}
                  />
                  <div className="mt-2 flex items-center gap-2 text-xs text-gray-400">
                    <Check className="w-3 h-3 text-primary" /> {t.crm.whatsapp.identityNote}
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-6 border-t border-gray-100 dark:border-gray-800 flex justify-end">
              <button
                type="submit" disabled={saving}
                className="btn-primary w-full md:w-auto inline-flex items-center justify-center gap-2 min-h-11 disabled:opacity-50"
              >
                {saving ? (
                  <RefreshCw className="w-5 h-5 animate-spin" />
                ) : (
                  <>
                    <Send className="w-5 h-5" />
                    <span>{t.crm.whatsapp.saveBtn}</span>
                  </>
                )}
              </button>
            </div>
          </form>

          <div className="mt-6 space-y-6">
            {canAssignHelpChats && <HelpSettingsCard />}
            <WhatsAppRiskCard />
          </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {/* New visit for the open chat: the same panel and rules as Citas. */}
      {visitPrefill && (
        <AppointmentFormPanel
          target={{ mode: "create", prefill: visitPrefill }}
          canOverbook={canOverbook}
          locale={localeFor(lang)}
          onClose={() => setVisitPrefill(null)}
          onSaved={(_kind, calendarSynced) => {
            setVisitPrefill(null);
            agendaToast.success(t.agenda.toastCreated);
            if (!calendarSynced) agendaToast.warning(t.agenda.toastCalendarNotUpdated);
          }}
        />
      )}

      {confirmDelete && (
        <div
          className="fixed inset-0 bg-black/40 z-[60] flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={() => { if (!deleting) setConfirmDelete(null); }}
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
                {confirmDelete.chat.pushName || confirmDelete.chat.remoteJid?.split('@')[0]}
              </span>
            </p>
            <p className="text-gray-400 dark:text-gray-500 text-xs mb-8 leading-relaxed">
              {t.crm.whatsapp.modalDeleteDesc2}
            </p>
            <div className="flex flex-col-reverse sm:flex-row gap-3">
              <button
                disabled={deleting}
                onClick={() => setConfirmDelete(null)}
                className="flex-1 px-6 py-3 text-sm font-semibold text-gray-700 dark:text-gray-200 bg-gray-100 dark:bg-gray-800 rounded-xl hover:bg-gray-200 dark:hover:bg-gray-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {t.crm.whatsapp.cancel}
              </button>
              <button
                disabled={deleting}
                onClick={confirmDeleteChat}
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
      )}

      {/* Custom Notification Modal */}
       {notificationState && (
        <div className="fixed inset-0 bg-black/40 z-[60] flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg w-full max-w-sm p-8 text-center border border-gray-100 dark:border-gray-800">
            <div className={`mx-auto w-16 h-16 rounded-full flex items-center justify-center mb-6 ${notificationState.type === 'error' ? 'bg-red-100 text-red-600' : 'bg-primary text-[color:var(--on-primary)]'}`}>
              {notificationState.type === 'error' ? <X size={32} /> : <Check size={32} />}
            </div>
            <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">{notificationState.title}</h3>
            <p className="text-gray-500 text-sm mb-8 leading-relaxed">{notificationState.message}</p>
            <button
              className="px-6 py-3 w-full text-sm font-semibold text-white bg-gray-900 dark:bg-gray-800 rounded-xl hover:bg-gray-800 dark:hover:bg-gray-700 transition-all "
              onClick={() => setNotificationState(null)}
            >
              {t.integrationsUi.understood}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
