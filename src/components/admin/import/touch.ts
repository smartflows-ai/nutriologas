// src/components/admin/import/touch.ts
// Ticket #207: the import screen on any phone, tablet or touch screen, in any browser and at any width, including a
// phone in "desktop mode" (wide layout, still a finger) and a narrow desktop window. The look the owner approved stays
// only where it was made for: a fine pointer (mouse, trackpad) on a screen at least 640 px wide. Everywhere else:
//  - fields use 16 px text, so phones do not zoom the page when a field is touched;
//  - what is tapped is at least 44 px high.
// Each class is written whole, because Tailwind finds classes by reading the source.

/** Field text: 16 px unless a mouse on a wide screen. */
export const FIELD_TEXT = "text-base [@media(pointer:fine)_and_(min-width:640px)]:text-sm";

/** Buttons, chips and checkbox rows: 44 px high unless a mouse on a wide screen. */
export const TOUCH_TARGET = "min-h-11 [@media(pointer:fine)_and_(min-width:640px)]:min-h-0";

/** Icon-only buttons (the page arrows, reload): 44 px wide too, unless a mouse on a wide screen. */
export const TOUCH_WIDTH = "min-w-11 [@media(pointer:fine)_and_(min-width:640px)]:min-w-0";

/**
 * A small control (the row checkbox) keeps its size and place but gets a 44 px area to tap: an invisible layer 12 px
 * around it, part of its label, so a tap there ticks it. It moves nothing, so it stays on with a mouse too.
 */
export const TOUCH_HIT = "relative before:absolute before:-inset-3 before:content-['']";
