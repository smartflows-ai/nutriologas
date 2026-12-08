// src/lib/item-handoff.ts
// Catalog items that a person of the business handles (Product.botHandling): the bot passes the chat to the team and
// the website sends the customer to WhatsApp. One rule for every vertical; the owner picks it per item. Pure, no I/O.
// The panel is never restricted: the owner and the staff book these items as any other.
export const BOT_HANDLINGS = ["AUTO", "INFO_THEN_STAFF", "STAFF_ONLY"] as const;
export type BotHandling = (typeof BOT_HANDLINGS)[number];

/** Shorter names are too likely to appear in a message by chance; the agent still handles them from the catalog. */
const MIN_NAME_LENGTH = 4;

/** The product id the model or the server names for item_inquiry: only a non-empty text counts. */
export function askedItemId(productId: unknown): string | null {
  return typeof productId === "string" && productId.length > 0 ? productId : null;
}

export interface HandledItem {
  botHandling?: string | null;
}

export function handlingOf(item: HandledItem): BotHandling {
  return BOT_HANDLINGS.find((mode) => mode === item.botHandling) ?? "AUTO";
}

export function needsStaff(item: HandledItem): boolean {
  return handlingOf(item) !== "AUTO";
}

/** STAFF_ONLY: neither the price nor the description is given to the bot or shown as a price on the website. */
export function hidesDetails(item: HandledItem): boolean {
  return handlingOf(item) === "STAFF_ONLY";
}

function words(text: string): string {
  return ` ${text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;
}

/**
 * The flagged item the customer named, only when there is no doubt: the whole name as whole words, and every other
 * name found in the message must be part of that one. `items` is the whole catalog, so a longer automatic item that
 * contains a flagged name ("Limpieza dental" over "Limpieza") stops the match.
 */
export function matchStaffItem<T extends HandledItem & { name: string }>(text: unknown, items: readonly T[]): T | null {
  if (typeof text !== "string" || !text.trim()) return null;
  const said = words(text);
  const found = items
    .map((item) => ({ item, name: words(item.name) }))
    .filter(({ name }) => name.trim().length >= MIN_NAME_LENGTH && said.includes(name));
  if (found.length === 0) return null;
  const longest = found.reduce((best, current) => (current.name.length > best.name.length ? current : best));
  if (!found.every(({ name }) => longest.name.includes(name))) return null;
  return needsStaff(longest.item) ? longest.item : null;
}

interface BotItemPayload {
  price: number | null;
  priceText: string;
  description: string | null;
  bookInstead: unknown;
  bookable: boolean;
  kind: string;
  modalityMode: string | null;
  modalities: readonly string[];
}

/**
 * What bot/context sends for one item. A flagged item is never bookable by the bot; with STAFF_ONLY the model gets
 * no price and no description, so it has nothing to repeat (a server rule, not a prompt instruction).
 */
export function redactForBot<T extends BotItemPayload>(payload: T, item: HandledItem, staffOnlyText: string) {
  const handling = handlingOf(item);
  if (handling === "AUTO") return { ...payload, handling };
  const view = { ...payload, handling, bookable: false, kind: "ATENCION_PERSONAL", bookInstead: null, modalityMode: null, modalities: [] as string[] };
  return handling === "STAFF_ONLY" ? { ...view, price: null, priceText: staffOnlyText, description: null } : view;
}
