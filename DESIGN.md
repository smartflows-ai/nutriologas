---
name: NewAigent tenant UI
description: The admin panel and public store every business gets, dressed in that business's own color and font.
colors:
  primary: "#16a34a"
  on-primary: "#ffffff"
  alert-red: "#b91c1c"
  alert-red-night: "#f87171"
  on-alert-red: "#ffffff"
  notice-amber: "#b45309"
  notice-amber-night: "#fbbf24"
  paper: "#ffffff"
  ink: "#111827"
  muted-ink: "#6b7280"
  hairline: "#e5e7eb"
  night: "#030712"
  night-raised: "#111827"
  night-hairline: "#1f2937"
typography:
  display:
    fontFamily: "var(--font-family-base), Inter, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: 1.2
  headline:
    fontFamily: "var(--font-family-base), Inter, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.3
  title:
    fontFamily: "var(--font-family-base), Inter, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: "var(--font-family-base), Inter, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "var(--font-family-base), Inter, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.4
rounded:
  sm: "6px"
  md: "8px"
  lg: "12px"
  full: "9999px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  button-danger:
    backgroundColor: "{colors.alert-red}"
    textColor: "{colors.on-alert-red}"
    rounded: "{rounded.md}"
    padding: "10px 20px"
  button-ghost:
    textColor: "{colors.muted-ink}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  input:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  chip-filter:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.muted-ink}"
    rounded: "{rounded.lg}"
    padding: "6px 12px"
  chip-filter-selected:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.lg}"
    padding: "6px 12px"
  card:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.lg}"
    padding: "24px"
  dialog:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "24px"
    width: "448px"
  toast:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "16px"
    width: "356px"
---

# Design System: NewAigent tenant UI

Scope: the screens a business and its customers use, the admin panel (`src/app/admin`, `src/components/admin`) and the public store (`src/app/(public)`, `src/components/shop`). The dark NewAigent brand pages (landing, legal, billing, 404) use the fixed `mk` palette in `tailwind.config.ts` and are not covered here. The rules that govern this file live in `.claude/rules/newaigent/ui-tenant.md`; when the two disagree, the rule file wins.

## Overview

**Creative North Star: "The Calm Front Desk" (La recepción tranquila)**

Every screen behaves like a good front desk: orderly, quiet and in the background, so the business and its customers can get on with their day. The surface is neutral paper (white by day, near-black at night), and the business's own color appears only where a person has to act: the main button, a selected filter, a checked box, a success mark. Nothing glows, nothing slides in for show, and nothing interrupts unless it matters.

The system is multi-tenant. One code base dresses itself in each business's `primaryColor` and font (`ThemeConfig`, injected as `--color-primary`, `--on-primary` and `--font-family-base`), so a screen must read just as well in a very light pastel as in a near-black brand, in light and dark mode, for a clinic, a vet or a store. The hex values in the frontmatter for `primary` and `on-primary` are only the platform default; code always uses the variables.

The tone is sober and flat (owner's choice, December 2026). Density follows the admin's work: compact `text-sm` lists and forms, generous space around groups, never cramped.

**Key Characteristics:**
- Neutral paper surfaces; the business color marks action and selection only.
- Flat cards with a hairline border; shadow only on what floats above the page.
- Status always carries an icon and a word; color is never the only signal.
- One way to ask before an action and one way to report its result (`src/components/ui/feedback/`).
- Every text comes from the dictionaries; no emoji, icons from `lucide-react`.

## Colors

A neutral paper-and-ink palette with one borrowed voice, the business's color, plus two fixed status colors that mean the same thing in every business.

### Primary
- **Business Color** (`var(--color-primary)`, default #16a34a): main buttons, selected chips, checked boxes, focus rings (`ring-primary/30`), the success check mark. Text on it always uses `--on-primary` (near-black on a light color, white on a dark one, computed by `readableTextOn`).

### Neutral
- **Paper** (#ffffff) and **Night** (#030712): page and card backgrounds in light and dark mode.
- **Ink** (#111827): titles and main text. **Muted Ink** (#6b7280): secondary text, hints and ghost buttons.
- **Hairline** (#e5e7eb) and **Night Hairline** (#1f2937): card, field and dialog borders.

### Status (fixed, the same for every business)
- **Alert Red** (rojo alerta, #b91c1c; #f87171 at night, `--feedback-danger`): errors and dangerous actions (delete, cancel, disconnect). Text on its fill uses `--on-danger`.
- **Notice Amber** (ámbar aviso, #b45309; #fbbf24 at night, `--feedback-warning`): "heads up" notices, partial successes.

### Named Rules
**The Borrowed Voice Rule.** The business color is the only accent and it marks action, never decoration: no tinted panels, no colored headings, no gradient.

**The Fixed Alarm Rule.** Red and amber are status, not brand. They come from the `--feedback-*` tokens only, never from a palette class (`red-600`, `amber-500`) or a hex in a component.

## Typography

**Body Font:** the business's own font (`--font-family-base`: Inter, Montserrat, Playfair Display, Roboto or Space Grotesk), falling back to Inter and the system sans.

**Character:** one family per business, carried everywhere, portals included; hierarchy comes from size and weight, not from a second face.

### Hierarchy
- **Display** (700, 30px, 1.2): the page title (`h1`).
- **Headline** (600, 24px, 1.3): section titles (`h2`).
- **Title** (600, 18px, 1.4): card, panel and dialog titles.
- **Body** (400, 14px, 1.5): forms, lists, dialog text. Free text from a business or the bot keeps its line breaks (`whitespace-pre-line`).
- **Label** (600, 12px): chips, badges and small field labels. Never uppercase.

### Named Rules
**The Portal Font Rule.** Anything rendered into `document.body` (dialogs, drawers, notices) declares `fontFamily: "var(--font-family-base), system-ui, sans-serif"`, or it loses the business's font.

## Layout

Admin screens are a sidebar plus a content column of cards; each settings card ends with its save button aligned right, with its status ("Saved") beside it on the right. Lists and forms are compact (`text-sm`, 8 to 16px gaps); groups are separated by 24px. On the phone, actions stack vertically with the main action on top of the dialog's button row, tap targets are at least 44px (`min-h-11`), and notices stay at the bottom right, lifted above the store's floating WhatsApp button.

## Elevation & Depth

Flat by default (owner's choice, December 2026). Cards and fields sit on the page with a hairline border and no shadow, or `shadow-sm` at most. Only what floats above the page casts a shadow: dialogs, side panels, drawers and notices use `shadow-lg` over a `bg-black/40` scrim. Layers follow one scale (`src/components/ui/feedback/layers.ts`): side panel `z-50`, dialog `z-[60]`, notice `z-[70]`.

### Named Rules
**The Float Earns Shadow Rule.** A shadow means "this is above the page". A card at rest never has more than `shadow-sm`; no colored shadows, no glow.

## Shapes

Gently rounded: 8px on buttons and fields (`rounded-lg`), 12px on cards, dialogs, notices and filter chips (`rounded-xl`), 6px on small badges (`rounded-md`), full circles for avatars and icon wells. Borders are 1px hairlines; no thick or colored side borders.

## Components

Discreet and precise (owner's choice): soft corners, quiet hover changes (opacity or a gray wash), a clear focus ring for keyboard users, no scaling or bouncing.

### Buttons
- **Shape:** gently rounded (8px).
- **Primary:** business color fill, `--on-primary` text, 8px 16px (`btn-primary`). One per view or card.
- **Danger:** Alert Red fill with `--on-danger` text, only inside a question before a dangerous action.
- **Ghost:** no fill, muted ink, gray wash on hover (`btn-ghost`); the safe choice in a dialog.
- **Hover / Focus:** `hover:opacity-90` on fills; keyboard focus shows a `ring-primary/30` ring. Disabled = 50% opacity and `not-allowed` cursor.
- **Labels:** a verb plus the thing ("Eliminar servicio", "Confirmar y avisar"), never "Sí", "OK" or "Aceptar".

### Chips
- **Style:** filter pills (`FilterChip`), 12px corners, label size; unselected on paper with a hairline border and muted ink, selected in the business color with `--on-primary` text.

### Cards / Containers
- **Corner Style:** 12px. **Background:** Paper / Night raised. **Border:** hairline. **Shadow:** none or `shadow-sm`. **Padding:** 24px.

### Inputs / Fields
- **Style:** the global `input` class: paper fill, hairline border, 8px corners, 8px 12px padding.
- **Focus:** business-color border and a `ring-primary/30` ring. Dropdowns use `select.input`; checkboxes use `check-themed`; numbers use `NumberField`.
- **Error:** the message under the field in Alert Red, with an icon.

### Dialogs (signature)
- `Dialog` is the only overlay: paper box, 12px corners, 24px padding, `shadow-lg` over a `bg-black/40` scrim, rendered into `document.body`. Tab stays inside, focus returns to the button that opened it, the page does not scroll behind it, and only the top dialog answers Escape.
- `ConfirmDialog` asks before an action that deletes or cancels, sends a message to someone, cuts something that keeps running, or loses unsaved work. The title names the thing, one sentence gives the consequence, a dangerous question starts on the safe button and shows the Alert Red icon. While the action runs nothing can close it; an error appears inside it.

### Notices (signature)
- `notify` / `FeedbackToaster`: a paper card at the bottom right (on the phone too), 12px corners, 16px padding, `shadow-lg`, at most three at once. Icon in the color of its kind, the word in ink, the message below, an optional action ("Deshacer", 5 seconds) and a close button. An error stays until it is closed.
- `InlineStatus`: "Guardando…", "Guardado" (check mark in the business color) or the error, beside the save button on its right.

## Do's and Don'ts

### Do:
- **Do** use `bg-primary`, `text-primary` and `text-[color:var(--on-primary)]` for the business color, and the `--feedback-*` tokens for red and amber.
- **Do** give every status an icon and a word, and every icon-only button an `aria-label`.
- **Do** ask before an action only through `ConfirmDialog` or `useConfirm`, and report its result only through `notify` or `InlineStatus`.
- **Do** check every screen in light and dark mode, with a very light and a very dark business color, with a long name, an empty value and another vertical.

### Don't:
- **Don't** put a hex value or a palette color (`green-600`, `red-500`) in a tenant component, or `text-white` on a business-color fill.
- **Don't** use gradients, blur, colored shadows, hover scaling or uppercase labels.
- **Don't** open a blocking window just to say "done", or show two notices for one action.
- **Don't** show a raw server or provider message; every error goes through `feedbackErrorText`.
- **Don't** use emoji as icons.
