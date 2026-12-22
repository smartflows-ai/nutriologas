"use client";
// src/components/admin/whatsapp/ChatBubble.tsx
// One message of the open chat: the file (if any), its text, the time, and the sending or failed state with its retry.
// With a file, its caption shows and the marker ("[Imagen]") never does (#182, bubbleTextOf).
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
}

export default function ChatBubble({ msg, zone, onRetry, onMediaChanged, quote, pills, contactName, highlighted, onJump }: Props) {
  const { t, lang } = useTranslation();
  return (
    <div className={`flex ${msg.fromMe ? 'justify-end' : 'justify-start'} ${pills.length > 0 ? 'pb-3' : ''}`}>
      {/* Flat, in the business's own color (ticket #250, rule 1): a sent bubble is a light tint of the theme color with dark
          text, a received one is neutral. The neutral hairline keeps a sent bubble visible when the color is very light
          or very dark. The corner of the sender is tighter, like a chat tail. */}
      <div className={`relative max-w-[85%] md:max-w-[75%] px-3 py-2 rounded-xl text-sm border ${highlighted ? 'ring-2 ring-gray-900/40 dark:ring-white/60' : ''} ${msg.sendState === "failed" ? 'border-dashed' : ''} ${msg.fromMe ? 'bg-primary/25 dark:bg-primary/40 text-gray-900 dark:text-gray-50 border-black/10 dark:border-white/20 rounded-tr-sm' : 'bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-50 border-gray-200 dark:border-gray-700 rounded-tl-sm'}`}>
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
