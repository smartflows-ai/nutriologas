"use client";
// src/components/admin/whatsapp/MessageList.tsx
// The scrolling area of an open chat: the day labels, the "N unread" line and the bubbles, in order. The page owns the
// refs, so it can follow a new message when the reader is at the bottom and stay put when they scrolled up.
import { Fragment, type RefObject } from "react";
import { DaySeparator, UnreadDivider } from "@/components/admin/whatsapp/ChatMarkers";
import ChatBubble from "@/components/admin/whatsapp/ChatBubble";
import { dayLabelOf } from "@/lib/chat-day-labels";
import { quoteViewOf, type ChatMsg, type ChatView, type ReactionPill } from "@/lib/chat-reactions";
import { useTranslation } from "@/i18n";

interface Props {
  shownMessages: any[];
  dayStarts: Set<number>;
  dividerAt: number;
  dividerCount: number;
  now: Date;
  zone: string;
  dayWords: { today: string; yesterday: string };
  containerRef: RefObject<HTMLDivElement>;
  endRef: RefObject<HTMLDivElement>;
  onScroll: () => void;
  onRetry: (msg: any) => void;
  onMediaChanged: () => void;
  /** Pills and originals of the loaded messages (groupChatMessages). */
  pillsOf: (messageId: string | null | undefined) => ReactionPill[];
  originalOf: ChatView<ChatMsg>["originalOf"];
  contactName: string;
  highlightId: string | null;
  onJump: (messageId: string) => void;
  /** Rule 7: which messages the panel may react to, how to react, and whether a reaction is on its way. */
  canReact: (msg: any) => boolean;
  onReact: (msg: any, emoji: string) => void;
  reactBusy: boolean;
}

export default function MessageList({
  shownMessages, dayStarts, dividerAt, dividerCount, now, zone, dayWords, containerRef, endRef, onScroll, onRetry, onMediaChanged, pillsOf, originalOf, contactName, highlightId, onJump, canReact, onReact, reactBusy,
}: Props) {
  const { lang } = useTranslation();
  return (
    <div
      ref={containerRef}
      data-message-scroll
      onScroll={onScroll}
      className="flex-1 overflow-y-auto scrollbar-slim px-3 py-4 md:p-6 space-y-1.5 md:space-y-2 bg-gray-50 dark:bg-gray-950"
    >
      {shownMessages.map((msg, i) => (
        <Fragment key={msg.id || i}>
        {dayStarts.has(i) && <DaySeparator label={dayLabelOf(msg.timestamp, now, zone, lang, dayWords)} />}
        {i === dividerAt && <UnreadDivider count={dividerCount} />}
        {/* data-msg-id: where a quote box jumps to */}
        <div data-msg-id={msg.id}>
          <ChatBubble
            msg={msg}
            zone={zone}
            onRetry={onRetry}
            onMediaChanged={onMediaChanged}
            quote={quoteViewOf(msg, originalOf)}
            pills={pillsOf(msg.id)}
            contactName={contactName}
            highlighted={!!msg.id && msg.id === highlightId}
            onJump={onJump}
            canReact={canReact(msg)}
            onReact={onReact}
            reactBusy={reactBusy}
          />
        </div>
        </Fragment>
      ))}
      <div ref={endRef} />
    </div>
  );
}
