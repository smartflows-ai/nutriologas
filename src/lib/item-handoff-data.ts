// src/lib/item-handoff-data.ts
// The booking tools (bot/availability, bot/book) refuse an item a person handles. The server raises the hand-off
// itself, so it happens even when the model ignores the prompt (same idea as the visit limit, #141).
import type { BotTenant } from "@/lib/bot";
import { raiseHelpForContact, type HelpContact } from "@/lib/help-handler";
import { staffReplyText } from "@/lib/item-handoff-text";

export async function needsStaffBody(bot: BotTenant, contact: HelpContact, item: { id: string; name: string }) {
  let handedOff = false;
  try {
    const result = await raiseHelpForContact(bot, contact, "item_inquiry", { productId: item.id });
    handedOff = result.status === "done";
  } catch (error: unknown) {
    console.error("[item-handoff] could not raise the hand-off", error instanceof Error ? error.message : "unknown");
  }
  const reply = staffReplyText(bot.messageLanguage, item.name, bot.staffTitle);
  const message = handedOff
    ? `Este lo atiende una persona y ya fue avisada. No lo agendes ni des mas detalles, y no llames a request_human_help. Dile al cliente: ${reply}`
    : `Este lo atiende una persona. No lo agendes: llama a request_human_help con reason item_inquiry y productId ${item.id}.`;
  return { success: false as const, error: "needs_staff" as const, handedOff, reply, message };
}
