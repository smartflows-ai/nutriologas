// src/lib/item-handoff-text.ts
// The fixed answer to a customer who asks about an item a person handles. Pure, no I/O.
import { es } from "@/i18n/es";
import { en } from "@/i18n/en";
import { fill } from "@/lib/utils";
import type { StaffTitle } from "@/lib/vertical-profile";

/** In the business language and with the name its team goes by. */
export function staffReplyText(language: string, itemName: string, staffTitle: StaffTitle): string {
  const messages = (language === "en" ? en : es).customerMessages;
  return fill(messages.itemHandoff, { item: itemName, who: messages.itemHandoffWho[staffTitle] });
}
