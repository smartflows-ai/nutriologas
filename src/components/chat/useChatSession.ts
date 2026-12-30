"use client";
// src/components/chat/useChatSession.ts
// The conversation of this browser tab: kept across reloads and section changes, gone when the tab closes or the
// person signs out. An answer that arrives after "new conversation" is dropped.
import { useEffect, useRef, useState } from "react";
import { parseStoredChat, trimChat, type ChatMessage } from "@/lib/assistant/chat-storage";

type Answer = (history: ChatMessage[]) => Promise<ChatMessage>;

export function useChatSession(storageKey: string, answer: Answer) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [restored, setRestored] = useState(false);
  const conversation = useRef(0);

  // Read after mount: the server render has no storage.
  useEffect(() => {
    try {
      setMessages(parseStoredChat(window.sessionStorage.getItem(storageKey)));
    } catch {}
    setRestored(true);
  }, [storageKey]);

  useEffect(() => {
    if (!restored) return;
    try {
      if (messages.length === 0) window.sessionStorage.removeItem(storageKey);
      else window.sessionStorage.setItem(storageKey, JSON.stringify(trimChat(messages)));
    } catch {}
  }, [messages, restored, storageKey]);

  const ask = async (history: ChatMessage[]) => {
    const id = conversation.current;
    setMessages(history);
    setLoading(true);
    const reply = await answer(history.filter((message) => !message.failed));
    if (id !== conversation.current) return;
    setMessages([...history, reply]);
    setLoading(false);
  };

  const send = (text: string) => {
    if (!text.trim() || loading) return;
    void ask([...messages.filter((message) => !message.failed), { role: "user", content: text.trim() }]);
  };

  /** Asks the last question again; nothing is resent without this click. */
  const retry = () => {
    if (loading) return;
    const history = messages.filter((message) => !message.failed);
    if (history[history.length - 1]?.role === "user") void ask(history);
  };

  const reset = () => {
    conversation.current += 1;
    setLoading(false);
    setMessages([]);
  };

  // A question left without an answer (the person changed screen while waiting) also offers "retry".
  const last = messages[messages.length - 1];
  const canRetry = !loading && !!last && (!!last.failed || last.role === "user");

  return { messages, loading, restored, canRetry, send, retry, reset };
}
