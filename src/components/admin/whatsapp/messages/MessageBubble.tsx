"use client";
// src/components/admin/whatsapp/messages/MessageBubble.tsx
// One message of "Mensajes personalizados" as the customer reads it: a bubble with sample data, its title, when it is
// sent, and a pencil to edit each text. The request to confirm is one bubble of two pieces, each with its own pencil.
import WhatsAppText from "./WhatsAppText";
import { Pencil, AlertCircle } from "lucide-react";
import { useTranslation } from "@/i18n";
import type { ReactNode } from "react";
import type { Bubble, MessageField } from "./messages-model";

interface Props {
  bubble: Bubble;
  dimmed: boolean;
  /** False when the business turned this message off: its text cannot be edited until it is turned back on. */
  editable?: boolean;
  /** Shown under the bubble: the thanks switch, the "reminders are off" link. */
  footer?: ReactNode;
  onEdit: (field: MessageField, opener: HTMLButtonElement) => void;
}

export default function MessageBubble({ bubble, dimmed, editable = true, footer, onEdit }: Props) {
  const { t } = useTranslation();
  const cm = t.crm.customMessages;
  const item = cm.items[bubble.id];
  const several = bubble.segments.length > 1;

  return (
    <article className="space-y-2" aria-labelledby={`bubble-${bubble.id}`}>
      {/* Only the message is dimmed: the switch in the footer stays fully readable so it can be turned back on. */}
      <div className={`space-y-2 ${dimmed ? "opacity-70" : ""}`}>
      <div>
        <h3 id={`bubble-${bubble.id}`} className="text-sm font-medium text-gray-900 dark:text-white">
          {item.title}
        </h3>
        <p className="text-xs text-gray-500 dark:text-gray-400">{item.when}</p>
      </div>

      <div className="rounded-xl rounded-tl-sm border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 divide-y divide-gray-200 dark:divide-gray-800 max-w-xl">
        {bubble.segments.map((segment) => {
          const name = cm.pieces[segment.field];
          return (
            <div key={segment.field} className="px-4 py-3 flex items-start gap-3">
              <div className={`min-w-0 flex-1 space-y-1 ${segment.off && !dimmed ? "opacity-60" : ""}`}>
                {several && <p className="text-xs text-gray-500 dark:text-gray-400">{cm.pieceNote} {name}</p>}
                {segment.intro && (
                  <p className="text-sm whitespace-pre-wrap break-words text-gray-500 dark:text-gray-400"><WhatsAppText text={segment.intro} /></p>
                )}
                <p className={`text-sm whitespace-pre-wrap break-words ${segment.state === "default" ? "text-gray-500 dark:text-gray-400" : "text-gray-900 dark:text-gray-100"}`}><WhatsAppText text={segment.text} /></p>
                {segment.off && <p className="text-xs font-medium text-gray-700 dark:text-gray-300">{cm.pieceNotSent}</p>}
                <p className="text-xs">
                  {segment.state === "custom" && <span className="font-medium text-gray-900 dark:text-white">{cm.badgeCustom}</span>}
                  {segment.state === "default" && <span className="text-gray-500 dark:text-gray-400">{cm.badgeDefault}</span>}
                  {segment.state === "invalid" && (
                    <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-300">
                      <AlertCircle size={12} />
                      {cm.badgeInvalid}
                    </span>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={(event) => onEdit(segment.field, event.currentTarget)}
                disabled={!editable}
                aria-label={cm.editAria.replace("{name}", name)}
                title={cm.edit}
                className="shrink-0 inline-flex items-center justify-center w-11 h-11 sm:w-8 sm:h-8 -m-2 rounded-lg text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-white disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
              >
                <Pencil size={16} />
              </button>
            </div>
          );
        })}
      </div>
      <p className="text-xs text-gray-500 dark:text-gray-400">{cm.sampleNote}</p>
      {bubble.legacyWhole && <p className="text-xs text-gray-600 dark:text-gray-400">{cm.legacyNote}</p>}
      </div>
      {footer}
    </article>
  );
}
