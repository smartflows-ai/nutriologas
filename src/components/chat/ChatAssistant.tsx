"use client";
// src/components/chat/ChatAssistant.tsx
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useTranslation } from "@/i18n";
import { fill } from "@/lib/utils";
import CreditsDrawer from "@/components/admin/CreditsDrawer";
import { chatStorageKey, type ChatMessage } from "@/lib/assistant/chat-storage";
import type { SuggestionKey, TodayItem } from "@/lib/assistant/today";
import type { CustomerSubject } from "@/lib/vertical-profile";
import { askAssistant } from "./askAssistant";
import AssistantThinkingIndicator from "./AssistantThinkingIndicator";
import ChatFooter from "./ChatFooter";
import ChatHeader from "./ChatHeader";
import EmptyState from "./EmptyState";
import MessageList from "./MessageList";
import { useChatSession } from "./useChatSession";

const MAX_FOLLOW_UPS = 3;

interface ChatAssistantProps {
  tenantId: string;
  userId: string;
  tenantName: string;
  subject: CustomerSubject;
  /** Null when today's counts could not be read: the panel is not shown. */
  today: TodayItem[] | null;
  suggestions: SuggestionKey[];
}

export default function ChatAssistant({ tenantId, userId, tenantName, subject, today, suggestions }: ChatAssistantProps) {
  const { t } = useTranslation();
  const a = t.crm.assistant;
  const [creditStatus, setCreditStatus] = useState<any>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const exhausted = !!creditStatus?.isExhausted;

  const questionText = (key: SuggestionKey) => fill(a.questions[key], { people: a.people[subject] });

  const fetchCreditStatus = () => {
    fetch("/api/credits")
      .then((r) => r.json())
      .then((d) => {
        if (d.creditStatus) setCreditStatus(d.creditStatus);
      })
      .catch(() => {});
  };

  const answer = async (history: ChatMessage[]): Promise<ChatMessage> => {
    const result = await askAssistant(history, t);
    if (result.exhausted) {
      setCreditStatus((prev: any) => ({ ...(prev ?? {}), isExhausted: true }));
      setDrawerOpen(true);
    } else if (result.creditStatus) {
      setCreditStatus(result.creditStatus);
      window.dispatchEvent(new CustomEvent("credits-updated", { detail: result.creditStatus }));
    } else if (!result.message.failed) {
      fetchCreditStatus();
    }
    return result.message;
  };

  const { messages, loading, restored, canRetry, send, retry, reset } = useChatSession(chatStorageKey(tenantId, userId), answer);

  const ask = (text: string) => {
    if (exhausted) {
      toast.error(t.crm.credits.exhaustedToast);
      setDrawerOpen(true);
      return;
    }
    send(text);
  };

  useEffect(() => {
    fetchCreditStatus();
    const params = new URLSearchParams(window.location.search);
    if (params.get("recharge") === "success") {
      toast.success(t.crm.credits.rechargeSuccess);
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  // Only the message area moves: scrollIntoView would also scroll the panel around it.
  useEffect(() => {
    const el = scroller.current;
    if (el && messages.length > 0) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  const empty = restored && messages.length === 0;
  // Once the conversation started, the questions not asked yet stay one tap away.
  const followUps = messages.length > 0 && !loading && !exhausted
    ? suggestions.map(questionText).filter((text) => !messages.some((m) => m.content === text)).slice(0, MAX_FOLLOW_UPS)
    : [];

  return (
    <div className="flex-1 flex flex-col min-h-0 w-full">
      <ChatHeader tenantName={tenantName} onReset={messages.length > 0 ? reset : undefined} />

      {/* The conversation sits in the same white frame as the WhatsApp screen. */}
      <div className="flex-1 min-h-0 flex flex-col rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-3 sm:p-4">
        <div ref={scroller} className="flex-1 min-h-0 overflow-y-auto scrollbar-slim pb-4 pr-2 -mr-2">
          <div className="mx-auto w-full max-w-3xl space-y-5">
            {empty ? (
              <EmptyState today={today} suggestions={suggestions} questionText={questionText} onAsk={ask} />
            ) : (
              // Only the messages are announced: the waiting line announces itself.
              <div aria-live="polite" className="space-y-5">
                <MessageList messages={messages} onRetry={canRetry ? retry : undefined} />
              </div>
            )}
            {loading && <AssistantThinkingIndicator />}
          </div>
        </div>

        <ChatFooter busy={loading} exhausted={exhausted} followUps={followUps} onAsk={ask} onRecharge={() => setDrawerOpen(true)} />
      </div>

      {drawerOpen && creditStatus && (
        <CreditsDrawer status={creditStatus} onClose={() => setDrawerOpen(false)} onRefresh={fetchCreditStatus} />
      )}
    </div>
  );
}
