// src/lib/item-handoff-text.ts
// The fixed answer to a customer who asks about an item a person handles. Pure, no I/O.
// With details (the item is "inform, then pass to a person") the price and the description go first, as written.
import { es } from "@/i18n/es";
import { en } from "@/i18n/en";
import { fill } from "@/lib/utils";
import type { StaffTitle } from "@/lib/vertical-profile";

export interface ItemDetails {
  priceText: string;
  description: string | null;
}

/** In the business language and with the name its team goes by. */
export function staffReplyText(language: string, itemName: string, staffTitle: StaffTitle, details?: ItemDetails): string {
  const messages = (language === "en" ? en : es).customerMessages;
  const reply = fill(messages.itemHandoff, { item: itemName, who: messages.itemHandoffWho[staffTitle] });
  if (!details) return reply;
  const about = [`*${itemName}*: ${details.priceText}`, details.description?.trim()].filter(Boolean).join("\n");
  return `${about}\n\n${reply}`;
}
