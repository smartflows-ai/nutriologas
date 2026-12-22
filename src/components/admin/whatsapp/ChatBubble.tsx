"use client";
// src/components/admin/whatsapp/ChatBubble.tsx
// One message of the open chat: the file (if any), its text, the time, and the sending or failed state with its retry.
// With a file, its caption shows and the marker ("[Imagen]") never does (#182, bubbleTextOf).
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Clock } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useTranslation } from "@/i18n";
import { localeFor } from "@/lib/utils";
import { MediaBubble } from "@/components/admin/whatsapp/media/MediaBubble";
import { bubbleTextOf } from "@/components/admin/whatsapp/media/media-view";
import { parseWhatsAppToMarkdown } from "@/components/admin/whatsapp/chat-text";
import { QuoteBox } from "@/components/admin/whatsapp/QuoteBox";
import { ReactionPills } from "@/components/admin/whatsapp/ReactionPills";
import { ReactionPicker } from "@/components/admin/whatsapp/ReactionPicker";
import type { QuoteView, ReactionPill } from "@/lib/chat-reactions";

interface Props {
  msg: any;
  zone: string;
  onRetry: (msg: any) => void;
  onMediaChanged: () => void;
  /** The message this one answers (rule 4), when it has one. */
  quote: QuoteView<any> | null;
  /** Reactions stuck to this message (rule 2). */
  pills: ReactionPill[];
  contactName: string;
  /** Flashes for a moment after a quote box jumped here. */
  highlighted: boolean;
  onJump: (messageId: string) => void;
  /** The panel may react to this message (rule 7): it has a real WhatsApp id and the chat has a phone number. */
  canReact: boolean;
  onReact: (msg: any, emoji: string) => void;
  reactBusy: boolean;
}

/** A touch held this long on a bubble opens the row of reactions (the hover button does not exist on a phone). */
const LONG_PRESS_MS = 450;
/** The row opens under the bubble when the bubble is closer than this to the top of the scrolling area. */
const ROOM_ABOVE_PX = 64;

export default function ChatBubble({ msg, zone, onRetry, onMediaChanged, quote, pills, contactName, highlighted, onJump, canReact, onReact, reactBusy }: Props) {
  const { t, lang } = useTranslation();
  const bubbleRef = useRef<HTMLDivElement>(null);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [below, setBelow] = useState(false);
  const myReaction = pills.find((pill) => pill.mine)?.emoji ?? "";

  const setOpen = (open: boolean) => {
    if (open && bubbleRef.current) {
      const bubble = bubbleRef.current.getBoundingClientRect();
      const area = bubbleRef.current.closest("[data-message-scroll]")?.getBoundingClientRect();
      setBelow(bubble.top - (area?.top ?? 0) < ROOM_ABOVE_PX);
    }
    setPickerOpen(open);
  };
  const clearPress = () => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = null;
  };
  useEffect(() => clearPress, []);
  return (
    <div className={`flex ${msg.fromMe ? 'justify-end' : 'justify-start'} ${pills.length > 0 ? 'pb-3' : ''}`}>
      {/* Flat, in the business's own color (ticket #250, rule 1): a sent bubble is a light tint of the theme color with dark
          text, a received one is neutral. The neutral hairline keeps a sent bubble visible when the color is very light
          or very dark. The corner of the sender is tighter, like a chat tail. */}
      <div
        ref={bubbleRef}
        onTouchStart={canReact ? () => { clearPress(); pressTimer.current = setTimeout(() => setOpen(true), LONG_PRESS_MS); } : undefined}
        onTouchEnd={canReact ? clearPress : undefined}
        onTouchMove={canReact ? clearPress : undefined}
        onTouchCancel={canReact ? clearPress : undefined}
        className={`group relative max-w-[85%] md:max-w-[min(75%,40rem)] px-3 py-2 rounded-xl text-sm border ${highlighted ? 'ring-2 ring-gray-900/40 dark:ring-white/60' : ''} ${msg.sendState === "failed" ? 'border-dashed' : ''} ${msg.fromMe ? 'bg-primary/25 dark:bg-primary/40 text-gray-900 dark:text-gray-50 border-black/10 dark:border-white/20 rounded-tr-sm' : 'bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-50 border-gray-200 dark:border-gray-700 rounded-tl-sm'}`}>
        {canReact && (
          <ReactionPicker
            open={pickerOpen}
            onOpenChange={setOpen}
            below={below}
            fromMe={!!msg.fromMe}
            current={myReaction}
            busy={reactBusy}
            onPick={(emoji) => onReact(msg, emoji)}
          />
        )}
        {quote && <QuoteBox view={quote} contactName={contactName} onJump={onJump} />}
        {msg.media && <MediaBubble media={msg.media} onChanged={onMediaChanged} />}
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
        <p role={msg.sendState === "failed" ? "alert" : undefined} className={`text-[11px] leading-none mt-1.5 text-right ${msg.fromMe ? 'text-gray-700 dark:text-gray-200' : 'text-gray-500 dark:text-gray-400'}`}>
          {new Date(msg.timestamp).toLocaleTimeString(localeFor(lang), { hour: '2-digit', minute: '2-digit', timeZone: zone })}
          {msg.sendState === "sending" && (
            <span className="inline-flex items-center gap-1 ml-2"><Clock size={12} aria-hidden="true" />{t.crm.whatsapp.sendingMessage}</span>
          )}
          {msg.sendState === "failed" && (
            <button
              type="button"
              onClick={() => onRetry(msg)}
              title={msg.failReason}
              className="inline-flex items-center gap-1 ml-2 underline font-medium"
            >
              <AlertTriangle size={12} aria-hidden="true" />{t.crm.whatsapp.sendFailed}
            </button>
          )}
        </p>
        <ReactionPills pills={pills} />
      </div>
    </div>
  );
}
