// src/lib/visit-chat-link.ts
// A visit's phone opens the patient's chat in the app's WhatsApp panel when it can (#245 D10). Pure rule, no I/O:
// the agenda read (visit-chat-link-data.ts) loads the chats and the permission, this file only decides.
// Tests: tests/visit-chat-link.test.ts.
//
// The pairing is the one the reminders already use for opt-outs (reminder-data.ts, whatsapp-permission.ts): the
// chat's jid digits and the visit's phone are both normalized with patientKeyOf, so "+52...", "52..." and "521..."
// are the same person.
import { patientKeyOf } from "./patient-key";
import { digitsOfJid } from "./whatsapp-permission";

const PHONE_JID_SUFFIX = "@s.whatsapp.net";
const MX_COUNTRY_CODE = "52";
const MX_MOBILE_PREFIX = "521";
const MX_KEY_LENGTH = 12; // 52 + 10 digits

export interface ChatRef {
  readonly id: string;
  readonly remoteJid: string;
  readonly updatedAt: Date | string;
}

/**
 * The jids a phone's chat may be stored under, so the agenda can ask for exactly the chats of its visits in one
 * query. A Mexican number appears as 52 + 10 digits or as 521 + 10 digits (WhatsApp mobile form).
 */
export function candidateJidsOf(phones: readonly (string | null | undefined)[]): string[] {
  const jids = new Set<string>();
  for (const phone of phones) {
    const key = patientKeyOf(phone);
    if (!key) continue;
    jids.add(`${key}${PHONE_JID_SUFFIX}`);
    if (key.length === MX_KEY_LENGTH && key.startsWith(MX_COUNTRY_CODE)) {
      jids.add(`${MX_MOBILE_PREFIX}${key.slice(MX_COUNTRY_CODE.length)}${PHONE_JID_SUFFIX}`);
    }
  }
  return Array.from(jids);
}

function timeOf(value: Date | string): number {
  const time = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isNaN(time) ? 0 : time;
}

/** The chat of each patient key. Groups, hidden-number (lid) chats and non-phone jids are left out. */
export function chatIdsByKey(chats: readonly ChatRef[]): Map<string, string> {
  const best = new Map<string, ChatRef>();
  for (const chat of chats) {
    if (!chat.remoteJid.endsWith(PHONE_JID_SUFFIX)) continue;
    const key = patientKeyOf(digitsOfJid(chat.remoteJid));
    if (!key) continue;
    const current = best.get(key);
    // Two chats for one phone: the most recently updated wins; on a tie the smaller id, so the read order never matters.
    const wins =
      !current ||
      timeOf(chat.updatedAt) > timeOf(current.updatedAt) ||
      (timeOf(chat.updatedAt) === timeOf(current.updatedAt) && chat.id < current.id);
    if (wins) best.set(key, chat);
  }
  return new Map(Array.from(best, ([key, chat]) => [key, chat.id]));
}

export function chatIdForPhone(phone: string | null | undefined, byKey: ReadonlyMap<string, string>): string | null {
  const key = patientKeyOf(phone);
  return key ? byKey.get(key) ?? null : null;
}

/** The link to the app's chat needs the permission to see chats and a WhatsApp connected to the business. */
export function chatLinkAllowed(access: { readonly canSeeChats: boolean; readonly connected: boolean }): boolean {
  return access.canSeeChats && access.connected;
}
