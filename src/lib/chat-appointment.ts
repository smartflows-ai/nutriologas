// src/lib/chat-appointment.ts
// The values the "Agendar cita" button of a WhatsApp chat puts in the visit form: the contact's number and the item
// they asked about. The name is left to the form, which already fills it from the patient registry. Pure, no I/O.
import { phoneFromJid } from "@/lib/whatsapp-phone";

export interface VisitPrefill {
  phone: string;
  productId: string;
}

export function visitPrefillFromChat(chat: { remoteJid: string; helpProductId?: string | null }): VisitPrefill {
  const digits = chat.remoteJid.endsWith("@g.us") ? null : phoneFromJid(chat.remoteJid);
  // WhatsApp writes Mexican mobiles as 52 1 + ten digits; the form and the patient registry use 52 + ten digits.
  const number = digits && /^521\d{10}$/.test(digits) ? `52${digits.slice(3)}` : digits;
  return { phone: number ? `+${number}` : "", productId: chat.helpProductId ?? "" };
}
