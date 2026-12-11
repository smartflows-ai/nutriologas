// src/components/shop/cart-undo.ts
// "Undo" after removing a cart item (D8): the item goes back where it was, with its quantity.
// Pure: it returns a new list and never changes the one it receives.
import type { CartItem } from "@/store/cart";

/** The cart with `item` back at `index` (or at the end when the cart got shorter). Unchanged when it is already there. */
export function restoreCartItem(items: readonly CartItem[], item: CartItem, index: number): CartItem[] {
  if (items.some((i) => i.id === item.id)) return items as CartItem[];
  const at = Math.min(Math.max(index, 0), items.length);
  return [...items.slice(0, at), item, ...items.slice(at)];
}
