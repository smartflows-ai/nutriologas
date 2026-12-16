// src/lib/chat-list-view.ts
// The WhatsApp chat list: the search over the chats already loaded, and how many rows are shown at once.
// Pure, no React, no I/O. The list is still fetched whole; the screen shows it one page at a time.

/** Rows shown at first, and added each time the list reaches its end. */
export const CHAT_PAGE_SIZE = 30;

/** Lower case, no accents, single spaces. */
function plain(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** The digits of a WhatsApp id (`5218180931785@s.whatsapp.net` gives `5218180931785`). */
function digitsOf(remoteJid: string): string {
  return (remoteJid.split("@")[0] ?? "").replace(/\D/g, "");
}

/** Whether a chat matches the search: name (any case, any accents) or phone digits. Empty query matches all. */
export function matchesChatQuery(chat: { pushName: string | null; remoteJid: string }, query: string): boolean {
  const q = plain(query);
  if (!q) return true;
  if (chat.pushName && plain(chat.pushName).includes(q)) return true;
  const queryDigits = q.replace(/\D/g, "");
  // Only a query with digits is looked up in the number, so a name query never matches by accident.
  return queryDigits.length > 0 && digitsOf(chat.remoteJid).includes(queryDigits);
}

/** Rows to show after one more page, never more than the chats there are. */
export function nextVisibleCount(current: number, total: number): number {
  return Math.min(current + CHAT_PAGE_SIZE, total);
}
