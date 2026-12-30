"use client";
// src/components/chat/Composer.tsx
import { useLayoutEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { useTranslation } from "@/i18n";
import { PRIMARY_EDGE } from "@/components/admin/whatsapp/look";

const MAX_HEIGHT_PX = 128;

export default function Composer({ busy, exhausted, onSend }: { busy: boolean; exhausted: boolean; onSend: (text: string) => void }) {
  const { t } = useTranslation();
  const chat = t.crm.assistant.chat;
  const [input, setInput] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const canSend = !!input.trim() && !busy && !exhausted;

  // Grows with the text and shrinks back after sending.
  useLayoutEffect(() => {
    const fit = () => {
      const el = box.current;
      if (!el) return;
      el.style.height = "auto";
      // scrollHeight leaves the border out: without adding it the box shows a scrollbar with one line.
      el.style.height = `${Math.min(el.scrollHeight + el.offsetHeight - el.clientHeight, MAX_HEIGHT_PX)}px`;
    };
    fit();
    // Turning the phone changes the font size and the width.
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [input]);

  const submit = () => {
    if (!canSend) return;
    onSend(input);
    setInput("");
  };

  return (
    <div className="flex gap-2 items-end">
      <textarea
        ref={box}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
        placeholder={exhausted ? t.assistantUi.creditsPlaceholder : chat.placeholder}
        aria-label={chat.placeholder}
        rows={1}
        disabled={exhausted}
        // 16 px on phones so iOS does not zoom into the box.
        className="input flex-1 min-w-0 resize-none min-h-11 py-2.5 text-base sm:text-sm disabled:opacity-50"
      />
      <button
        type="button"
        onClick={submit}
        disabled={!canSend}
        aria-label={chat.send}
        className={`${PRIMARY_EDGE} w-11 h-11 shrink-0 bg-primary hover:bg-primary/90 disabled:opacity-40 disabled:cursor-not-allowed text-[color:var(--on-primary)] rounded-xl flex items-center justify-center transition-colors`}
      >
        <Send size={18} />
      </button>
    </div>
  );
}
