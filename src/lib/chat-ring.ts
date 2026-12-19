// src/lib/chat-ring.ts
// The new-message sound of the WhatsApp panel (plan importadas-mover-google §D; owner, 2026-12-19). It rings once when a
// patient's message raises any chat's count (reactions, the bot and the team never raise it: chat-unread.ts). The first
// answer after loading only sets the baseline, so a load or a reload never rings. Muted per computer; two open tabs ring
// once, best effort. Pure and browser-safe.
//
// Metaphor: the doorbell rings when a patient knocks, once for three knocks, and each house can switch its bell off.

/** Another tab that rang this recently stops this one from ringing too. */
export const RING_DEDUP_MS = 3_000;

export type UnreadSnapshot = Readonly<Record<string, number>>;

/** Each chat's new-message count, by chat id; a missing count is 0. */
export function unreadSnapshotOf(chats: readonly { id: string; unreadCount?: number | null }[]): UnreadSnapshot {
  return Object.fromEntries(chats.map((chat) => [chat.id, chat.unreadCount ?? 0]));
}

/** Whether any chat's count rose since the last answer (a new chat with a count counts). Null previous: the baseline. */
export function shouldRing(previous: UnreadSnapshot | null, current: UnreadSnapshot): boolean {
  if (!previous) return false;
  return Object.entries(current).some(([id, count]) => count > (previous[id] ?? 0));
}

/** Not muted on this computer, and no other tab rang a moment ago. A clock that went back never silences it. */
export function ringAllowed(state: { muted: boolean; lastRingAt: number | null; now: number }): boolean {
  if (state.muted) return false;
  if (state.lastRingAt === null || state.lastRingAt > state.now) return true;
  return state.now - state.lastRingAt >= RING_DEDUP_MS;
}
