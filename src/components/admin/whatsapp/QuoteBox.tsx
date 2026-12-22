"use client";
// src/components/admin/whatsapp/QuoteBox.tsx
// Ticket #250, rule 4: the box above the text of a message that answers another one. A bar in the business color, who
// wrote the original ("Tú" for the business, the team and the bot; the contact's name otherwise) and its first lines.
// With the original on screen the box is a button that jumps to it; without it (rule 3) it only shows the saved text.
import { useTranslation } from "@/i18n";
import { bubbleTextOf } from "@/components/admin/whatsapp/media/media-view";
import { PRIMARY_BAR } from "@/components/admin/whatsapp/look";
import { isMediaMarker } from "@/lib/wa-message-content";
import type { ChatMsg, QuoteView } from "@/lib/chat-reactions";

interface Props {
  view: QuoteView<ChatMsg & { media?: unknown }>;
  contactName: string;
  onJump: (messageId: string) => void;
}

type KindWords = { kindImage: string; kindAudio: string; kindVideo: string; kindDocument: string; kindSticker: string };

/** A file marker ("[Audio]") is shown as its word ("Audio"); any other text is shown as it came. */
function quotedTextOf(view: Props["view"], words: KindWords, fallback: string): string {
  const original = view.original;
  const saved = view.preview ?? (original ? bubbleTextOf(String(original.content ?? ""), (original.media ?? null) as never) : null);
  if (!saved) return fallback;
  if (!isMediaMarker(saved)) return saved;
  if (saved.includes("Audio")) return words.kindAudio;
  if (saved.includes("Video")) return words.kindVideo;
  if (saved.includes("Documento")) return words.kindDocument;
  if (saved.includes("Sticker")) return words.kindSticker;
  if (saved.includes("Imagen") || saved.includes("Foto")) return words.kindImage;
  return fallback;
}

export function QuoteBox({ view, contactName, onJump }: Props) {
  const { t } = useTranslation();
  const author = view.author === "business" ? t.crm.whatsapp.quoteYou : view.author === "contact" ? contactName : null;
  const text = quotedTextOf(view, t.crm.whatsapp.media, t.crm.whatsapp.quoteNoText);
  const box = `block w-full text-left mb-1.5 rounded-lg border-l-4 ${PRIMARY_BAR} bg-black/5 dark:bg-white/10 px-2.5 py-1.5`;
  const content = (
    <>
      {author && <span className="block text-xs font-semibold text-gray-900 dark:text-white truncate">{author}</span>}
      <span className="block text-xs text-gray-700 dark:text-gray-200 line-clamp-3 whitespace-pre-wrap break-words">{text}</span>
    </>
  );
  const original = view.original;
  if (!original?.id) return <div className={box}>{content}</div>;
  const id = original.id;
  return (
    <button type="button" onClick={() => onJump(id)} aria-label={t.crm.whatsapp.quoteJump} className={`${box} hover:bg-black/10 dark:hover:bg-white/15 transition-colors`}>
      {content}
    </button>
  );
}
