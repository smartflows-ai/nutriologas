// src/components/admin/whatsapp/look.ts
// Shared pieces of the look of the chats screen (ticket #250, approved sketch).

/**
 * A thin edge for a piece filled with the business color (unread count, "in my charge" badge, send button, the switch
 * when on). In dark mode a very dark business color vanishes on a dark surface; the edge is the same color lightened,
 * so it works for any tenant color and a light one simply gets a slightly lighter outline. Light mode keeps no edge.
 */
export const PRIMARY_EDGE =
  "border border-transparent dark:border-[color:color-mix(in_srgb,rgb(var(--color-primary-rgb))_60%,white)]";

/** The bar of a quote box: the business color, lightened in dark mode like PRIMARY_EDGE so a very dark color still shows. */
export const PRIMARY_BAR =
  "border-primary dark:border-[color:color-mix(in_srgb,rgb(var(--color-primary-rgb))_60%,white)]";
