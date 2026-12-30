"use client";
// src/components/chat/MessageList.tsx
// The conversation: the person's text in a tint of the business color, the assistant's answer in a neutral bubble.
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { Copy, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { useTranslation } from "@/i18n";
import { PRIMARY_EDGE } from "@/components/admin/whatsapp/look";
import type { ChatMessage } from "@/lib/assistant/chat-storage";

const HEADING = "font-semibold text-gray-900 dark:text-white mt-3 mb-1";

const MARKDOWN: Components = {
  h1: ({ children }) => <h2 className={`text-base ${HEADING}`}>{children}</h2>,
  h2: ({ children }) => <h3 className={`text-sm ${HEADING}`}>{children}</h3>,
  h3: ({ children }) => <h4 className={`text-sm ${HEADING}`}>{children}</h4>,
  p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
  strong: ({ children }) => <strong className="font-semibold text-gray-900 dark:text-white">{children}</strong>,
  ul: ({ children }) => <ul className="list-disc space-y-1 mb-2 pl-5">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal space-y-1 mb-2 pl-5">{children}</ol>,
  pre: ({ children }) => (
    <pre className="bg-gray-200/70 dark:bg-gray-900 rounded-lg p-3 text-xs my-2 whitespace-pre-wrap break-words">{children}</pre>
  ),
  blockquote: ({ children }) => (
    <blockquote className="border-l-2 border-gray-300 dark:border-gray-700 pl-3 my-2 text-gray-600 dark:text-gray-300">{children}</blockquote>
  ),
  hr: () => <hr className="border-gray-200 dark:border-gray-800 my-3" />,
  table: ({ children }) => (
    <div className="overflow-x-auto my-3 rounded-lg border border-gray-200 dark:border-gray-800 scrollbar-slim">
      <table className="min-w-full text-xs">{children}</table>
    </div>
  ),
  th: ({ children }) => <th className="px-3 py-2 text-left font-semibold border-b border-gray-200 dark:border-gray-800">{children}</th>,
  td: ({ children }) => <td className="px-3 py-2 border-b border-gray-100 dark:border-gray-800/60">{children}</td>,
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="underline text-[color:var(--primary-text)]">
      {children}
    </a>
  ),
};

const ACTION =
  "inline-flex items-center gap-1.5 min-h-11 sm:min-h-8 px-2 mt-1 rounded-lg text-xs text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors";

export default function MessageList({ messages, onRetry }: { messages: ChatMessage[]; onRetry?: () => void }) {
  const { t } = useTranslation();
  const chat = t.crm.assistant.chat;

  const copy = (text: string) => {
    navigator.clipboard
      ?.writeText(text)
      .then(() => toast.success(chat.copied))
      .catch(() => {});
  };

  return (
    <>
      {messages.map((message, i) =>
        message.role === "user" ? (
          <div key={i} className="flex justify-end">
            <p className={`${PRIMARY_EDGE} max-w-[85%] rounded-xl bg-primary/25 dark:bg-primary/40 px-4 py-2.5 text-sm text-gray-900 dark:text-white whitespace-pre-wrap break-words`}>
              {message.content}
            </p>
          </div>
        ) : (
          <div key={i} className="min-w-0">
            <div className="w-fit max-w-full rounded-xl bg-gray-100 dark:bg-gray-800 px-4 py-3 text-sm leading-relaxed text-gray-800 dark:text-gray-200 break-words">
              <ReactMarkdown remarkPlugins={[remarkGfm]} components={MARKDOWN}>
                {message.content}
              </ReactMarkdown>
            </div>
            {!message.failed && (
              <button type="button" onClick={() => copy(message.content)} className={ACTION} aria-label={chat.copy} title={chat.copy}>
                <Copy size={14} />
                {chat.copy}
              </button>
            )}
          </div>
        ),
      )}
      {onRetry && (
        <button type="button" onClick={onRetry} className={ACTION}>
          <RotateCcw size={14} />
          {chat.retry}
        </button>
      )}
    </>
  );
}
