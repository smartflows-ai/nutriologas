"use client";
// src/components/admin/whatsapp/MessageList.tsx
// The scrolling area of an open chat: the day labels, the "N unread" line and the bubbles, in order. The page owns the
// refs, so it can follow a new message when the reader is at the bottom and stay put when they scrolled up.
import { Fragment, type RefObject } from "react";
import { DaySeparator, UnreadDivider } from "@/components/admin/whatsapp/ChatMarkers";
import ChatBubble from "@/components/admin/whatsapp/ChatBubble";
import { dayLabelOf } from "@/lib/chat-day-labels";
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
}

export default function MessageList({
  shownMessages, dayStarts, dividerAt, dividerCount, now, zone, dayWords, containerRef, endRef, onScroll, onRetry, onMediaChanged,
}: Props) {
  const { lang } = useTranslation();
  return (
    <div
      ref={containerRef}
      onScroll={onScroll}
      className="flex-1 overflow-y-auto scrollbar-slim px-3 py-4 md:p-6 space-y-1.5 md:space-y-2 bg-gray-50 dark:bg-gray-950"
    >
      {shownMessages.map((msg, i) => (
        <Fragment key={msg.id || i}>
        {dayStarts.has(i) && <DaySeparator label={dayLabelOf(msg.timestamp, now, zone, lang, dayWords)} />}
        {i === dividerAt && <UnreadDivider count={dividerCount} />}
        <ChatBubble msg={msg} zone={zone} onRetry={onRetry} onMediaChanged={onMediaChanged} />
        </Fragment>
      ))}
      <div ref={endRef} />
    </div>
  );
}
