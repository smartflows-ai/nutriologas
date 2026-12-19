"use client";
// src/components/admin/whatsapp/useChatRead.ts
// Marks the open chat read (plan importadas-mover-google, W2): on opening it, and again when new messages arrive while
// it is open, but only while the page is visible and focused (a reception PC left open must not clear it for the
// team). The count it had when opened draws the "N unread" line, which stays while the chat stays open.
import { useCallback, useEffect, useRef, useState } from "react";
import { mayMarkRead } from "@/lib/chat-unread";

function pageAllowsRead(): boolean {
  return mayMarkRead({ visibility: document.visibilityState, focused: document.hasFocus() });
}

export function useChatRead(
  chatId: string | undefined,
  unreadCount: number,
  onCleared: (chatId: string) => void,
): { dividerCount: number } {
  const [dividerCount, setDividerCount] = useState(0);
  const firstReadDone = useRef<string | null>(null);
  // The chat whose read is in flight, and the chat on screen now: an answer for a chat already left never draws its
  // line on the next one.
  const pending = useRef<string | null>(null);
  const onScreen = useRef(chatId);
  onScreen.current = chatId;

  const markRead = useCallback(async () => {
    if (!chatId || pending.current === chatId || !pageAllowsRead()) return;
    pending.current = chatId;
    try {
      const res = await fetch(`/api/apps/whatsapp/chats/${chatId}/read`, { method: "POST" });
      if (!res.ok) return;
      const body = (await res.json()) as { wasUnread?: number };
      // Only the first read of this chat draws the line; later ones are messages seen as they arrive.
      if (onScreen.current === chatId && firstReadDone.current !== chatId) {
        firstReadDone.current = chatId;
        setDividerCount(body.wasUnread ?? 0);
      }
      onCleared(chatId);
    } catch {
      // Not marked: the next arrival or return to the page tries again.
    } finally {
      if (pending.current === chatId) pending.current = null;
    }
  }, [chatId, onCleared]);

  // A new chat on screen: the line starts empty and the chat is read (when the page allows it).
  useEffect(() => {
    setDividerCount(0);
    firstReadDone.current = null;
    void markRead();
  }, [chatId]); // eslint-disable-line react-hooks/exhaustive-deps

  // New messages while the chat is open (the list refresh brings the count).
  useEffect(() => {
    if (unreadCount > 0) void markRead();
  }, [unreadCount, markRead]);

  // Back to the page: whatever arrived meanwhile is read now.
  useEffect(() => {
    const onReturn = () => void markRead();
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, [markRead]);

  return { dividerCount };
}
