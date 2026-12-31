"use client";

import { useState, useEffect, useRef, useCallback, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { MessageSquare } from "lucide-react";
import { uniqueById, visibleMessages } from "@/lib/chat-pending-messages";
import { CHAT_PAGE_SIZE, matchesChatQuery } from "@/lib/chat-list-view";
import AppointmentFormPanel from "@/components/admin/appointments/AppointmentFormPanel";
import { visitPrefillFromChat, type VisitPrefill } from "@/lib/chat-appointment";
import { localeFor } from "@/lib/utils";
import { useTranslation } from "@/i18n";
import { useChatRead } from "@/components/admin/whatsapp/useChatRead";
import { useNewMessageSound } from "@/components/admin/whatsapp/useNewMessageSound";
import { dayStartIndexes } from "@/lib/chat-day-labels";
import { groupChatMessages } from "@/lib/chat-reactions";
import { isReactableChatJid, reactableKeyOf } from "@/lib/chat-react-rules";
import { unreadDividerIndex } from "@/lib/chat-unread";
import { DEFAULT_TIME_ZONE } from "@/lib/clinic-time";
import { translateApiError } from "@/i18n/validation";
import PendingConfirmations from "@/components/admin/PendingConfirmations";
import MessagesTab from "@/components/admin/whatsapp/messages/MessagesTab";
import { useCan, useCanOpen, useTenantMeta } from "@/components/admin/TenantMeta";
import { toast } from "@/hooks/useToast";
import { toast as agendaToast } from "sonner";
import HelpBanner, { type HelpAssistant } from "@/components/admin/whatsapp/HelpBanner";
import AssignedBar from "@/components/admin/whatsapp/AssignedBar";
import { customerWroteAgain, needsHelp } from "@/lib/help-view";
import WhatsAppHeader, { type WhatsAppTab } from "@/components/admin/whatsapp/WhatsAppHeader";
import ChatList, { type HelpFilter } from "@/components/admin/whatsapp/ChatList";
import ChatHeader from "@/components/admin/whatsapp/ChatHeader";
import OptOutBand from "@/components/admin/whatsapp/OptOutBand";
import MessageList from "@/components/admin/whatsapp/MessageList";
import Composer from "@/components/admin/whatsapp/Composer";
import SettingsTab from "@/components/admin/whatsapp/SettingsTab";
import { DeleteChatDialog, NoticeDialog, type ChatNotice } from "@/components/admin/whatsapp/ChatDialogs";

// The page reads the ?chat= link with useSearchParams, which needs a Suspense boundary in the App Router.
/** How long the original of a quote stays marked after the jump. */
const HIGHLIGHT_MS = 1600;
// On a phone the dynamic viewport (100dvh leaves out the browser's bars, so the composer stays on screen) caps the page; browsers
// without dvh keep the 100vh value. With a chat open the page has no padding around it; on the list it has 0.5 rem on each side.
const PHONE_CHAT_CAP = "max-md:max-h-[100vh] max-md:supports-[height:100dvh]:max-h-[100dvh]";
const PHONE_LIST_CAP = "max-md:max-h-[calc(100vh-1rem)] max-md:supports-[height:100dvh]:max-h-[calc(100dvh-1rem)]";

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
  const [activeTab, setActiveTab] = useState<WhatsAppTab>("chats");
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
  const [notificationState, setNotificationState] = useState<ChatNotice | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ chat: any } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [botBusy, setBotBusy] = useState(false);
  const [draft, setDraft] = useState("");
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const botOn = selectedChat?.botEnabled !== false;
  // Chats that need a person (HITL): filter, the owner's list of assistants, and a clock for the waiting times.
  const [helpFilter, setHelpFilter] = useState<HelpFilter>("all");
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
  // #250 rule 4: a quote box jumps to its original and flashes it for a moment.
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const jumpToMessage = useCallback((messageId: string) => {
    const target = messagesContainerRef.current?.querySelector(`[data-msg-id="${CSS.escape(messageId)}"]`);
    if (!target) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
    setHighlightId(messageId);
    if (highlightTimer.current) clearTimeout(highlightTimer.current);
    highlightTimer.current = setTimeout(() => setHighlightId(null), HIGHLIGHT_MS);
  }, []);
  useEffect(() => () => { if (highlightTimer.current) clearTimeout(highlightTimer.current); }, []);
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

  const loadedMessages = visibleMessages(messages, unsentMessages, selectedChatId ?? "");
  // #250: reactions stuck to a loaded message leave the list and show as pills on it; the rest stay as lines.
  const { rows: shownMessages, pillsOf, originalOf } = groupChatMessages(loadedMessages);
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

  // #250 rule 7: a person of the team reacts to a message from the panel. Nothing is drawn before the server says yes:
  // the pill comes back with the reloaded list, so a failed reaction leaves nothing behind.
  const [reactBusy, setReactBusy] = useState(false);
  const canReactTo = (msg: any) =>
    !!selectedChat && isReactableChatJid(selectedChat.remoteJid) && !msg.sendState && reactableKeyOf(msg) !== null;
  const reactToMessageOnScreen = async (msg: any, emoji: string) => {
    if (!selectedChat || reactBusy) return;
    setReactBusy(true);
    try {
      const res = await fetch(`/api/apps/whatsapp/chats/${selectedChat.id}/react`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId: msg.id, emoji }),
      });
      if (!res.ok) {
        const error = await res.json().catch(() => null);
        setNotificationState({
          title: t.whatsappUi.errorTitle,
          message: translateApiError(t, error?.error) || t.crm.whatsapp.help.actionError,
          type: "error",
        });
        return;
      }
      await fetchMessages(selectedChat.id);
    } catch {
      setNotificationState({ title: t.whatsappUi.errorTitle, message: t.crm.whatsapp.help.actionError, type: "error" });
    } finally {
      setReactBusy(false);
    }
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
    // #250, rule 8: this page leaves the admin width cap in its four tabs (data-admin-wide, read by the admin layout with
    // CSS alone) and takes the whole height of the frame. The four tabs share the same left and right edge, so the module
    // reads as one screen (owner, 2026-12-22): no tab carries a frame of its own. On a phone with a chat open the chat uses
    // the whole screen (data-chat-open) and the title and tabs hide.
    <div
      data-admin-wide=""
      data-chat-open={activeTab === "chats" && selectedChat ? "" : undefined}
      // A browser without :has() cannot read the marker: the page keeps the height it had before (the frame's cap stays), and
      // only a browser that can read it fills the frame.
      className={`h-[calc(100vh-8.75rem)] supports-[selector(:has(*))]:h-full min-h-[28rem] flex flex-col ${activeTab === "chats" && selectedChat ? PHONE_CHAT_CAP : PHONE_LIST_CAP}`}
    >
      <WhatsAppHeader
        hiddenOnPhone={activeTab === "chats" && !!selectedChat}
        phone={config.waPhoneNumber}
        activeTab={activeTab}
        onSelectTab={(id) => { setActiveTab(id); if (id === "chats" || id === "confirmations") setSelectedChat(null); }}
        chatListCollapsed={chatListCollapsed}
        onToggleList={() => setChatListCollapsed(c => !c)}
      />

      {/* Every tab fills the same box: the same card (the chats frame, as WhatsAppRiskCard) and a stable scrollbar gutter,
          so the right edge is the same on all four (owner, 2026-12-19). */}
      {activeTab === "chats" ? (
        <div className="flex-1 min-h-0 flex overflow-hidden [scrollbar-gutter:stable]">
        <div className={`flex-1 min-w-0 flex overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 max-md:rounded-none max-md:border-x-0 ${selectedChat ? "max-md:border-0" : ""}`}>
          <ChatList
            chats={chats}
            listedChats={listedChats}
            selectedChat={selectedChat}
            chatListCollapsed={chatListCollapsed}
            helpFilter={helpFilter}
            setHelpFilter={setHelpFilter}
            chatQuery={chatQuery}
            setChatQuery={setChatQuery}
            visibleChatCount={visibleChatCount}
            setVisibleChatCount={setVisibleChatCount}
            viewerId={viewerId}
            now={now}
            zone={zone}
            dayWords={dayWords}
            sound={sound}
            canDeleteChat={canDeleteChat}
            onRefresh={fetchData}
            onSelect={setSelectedChat}
            onDelete={requestDeleteChat}
          />

          {/* Messages Area */}
          <div className={`flex-1 min-w-0 flex flex-col bg-white dark:bg-gray-900 ${!selectedChat ? 'hidden md:flex items-center justify-center' : 'flex'}`}>
            {selectedChat ? (
              <>
                <ChatHeader
                  selectedChat={selectedChat}
                  botOn={botOn}
                  botBusy={botBusy}
                  canNewVisit={!!(isBookingEnabled && canBook)}
                  onBack={() => setSelectedChat(null)}
                  onNewVisit={() => setVisitPrefill(visitPrefillFromChat(selectedChat))}
                  onToggleBot={toggleBot}
                />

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

                {/* With no open request the band is gone: the owner can still change or release who is in charge. */}
                {!needsHelp(selectedChat) && canAssignHelpChats && selectedChat.assignedToId && (
                  <AssignedBar
                    assignedToId={selectedChat.assignedToId}
                    assignedToName={selectedChat.assignedTo?.name || selectedChat.assignedTo?.email || null}
                    assistants={assistants}
                    busy={helpBusy}
                    onAssign={(assigneeId) => void helpAction("assign", assigneeId)}
                  />
                )}

                {/* The patient asked to stop messages (QA 2026-11-20): say what that blocks, and offer the way back. */}
                {selectedChat.optedOutAt && (
                  <OptOutBand
                    reactivateChecked={reactivateChecked}
                    setReactivateChecked={setReactivateChecked}
                    helpBusy={helpBusy}
                    onReactivate={() => void helpAction("reactivate")}
                  />
                )}

                <MessageList
                  shownMessages={shownMessages}
                  dayStarts={dayStarts}
                  dividerAt={dividerAt}
                  dividerCount={dividerCount}
                  now={now}
                  zone={zone}
                  dayWords={dayWords}
                  containerRef={messagesContainerRef}
                  endRef={messagesEndRef}
                  onScroll={handleMessagesScroll}
                  onRetry={(msg) => selectedChat && void deliverMessage(selectedChat.id, msg.content, msg.id)}
                  onMediaChanged={() => selectedChat && void fetchMessages(selectedChat.id)}
                  pillsOf={pillsOf}
                  originalOf={originalOf}
                  contactName={selectedChat.pushName || t.whatsappUi.client}
                  highlightId={highlightId}
                  onJump={jumpToMessage}
                  canReact={canReactTo}
                  onReact={(msg, emoji) => void reactToMessageOnScreen(msg, emoji)}
                  reactBusy={reactBusy}
                />

                {/* Composer: the owner can write to the contact; sending pauses the bot */}
                <Composer
                  selectedChat={selectedChat}
                  botOn={botOn}
                  botBusy={botBusy}
                  draft={draft}
                  setDraft={setDraft}
                  composerRef={composerRef}
                  onSend={sendMessage}
                  onToggleBot={toggleBot}
                />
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
            <SettingsTab
              config={config}
              setConfig={setConfig}
              saving={saving}
              handleSaveConfig={handleSaveConfig}
              canAssignHelpChats={canAssignHelpChats}
            />
          </div>
        </div>
      )}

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
        <DeleteChatDialog
          chat={confirmDelete.chat}
          deleting={deleting}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={confirmDeleteChat}
        />
      )}

      {/* Custom Notification Modal */}
      {notificationState && <NoticeDialog notice={notificationState} onClose={() => setNotificationState(null)} />}
    </div>
  );
}
