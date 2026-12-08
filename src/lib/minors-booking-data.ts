// src/lib/minors-booking-data.ts
// The hand-off bot/book raises when the business does not book minors (ticket #177). Same path as the visit limit
// (booking-limit-data.ts): the server raises it, so it does not depend on the model calling a tool.
import type { BotTenant } from "@/lib/bot";
import { raiseHelpForContact } from "@/lib/help-handler";

/**
 * True when the contact's chat was found and handed over; false when there is no chat or the hand-off failed (the
 * error is logged): the agent is then told not to promise a person, and the refusal is never lost to a database error.
 */
export async function handOffMinorsNotServed(bot: BotTenant, customerPhone: unknown): Promise<boolean> {
  try {
    const handoff = await raiseHelpForContact(bot, { customerPhone }, "minors_not_served");
    return handoff.status === "done";
  } catch (error) {
    console.error("minors_not_served hand-off failed", error);
    return false;
  }
}
