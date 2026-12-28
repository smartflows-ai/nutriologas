---
paths:
  - "src/app/**/*.tsx"
  - "src/components/**"
  - "src/app/globals.css"
  - "tailwind.config.*"
  - "src/lib/theme-vars.ts"
  - "src/lib/tenant-metadata.ts"
---

> Moved from `CLAUDE.md` on 2026-11-20. Loads only when a matching file is read.

## Dynamic Theming and Custom Typography

The system respects the colors and typography configured by each business in `/admin/apariencia` (`ThemeConfig`):
- **CSS variables**: Injected in `:root` as `--color-primary`, `--color-secondary`, `--color-accent` and `--font-family-base`.
- **Google Fonts**: Pre-loaded in `src/app/layout.tsx` (`Inter`, `Montserrat`, `Playfair Display`, `Roboto`, `Space Grotesk`).
- **Tailwind**: Configured with `colors.primary = "var(--color-primary)"` and `fontFamily.sans = ["var(--font-family-base)", ...]`.
- **Link previews (ticket #116)**: on a business subdomain, `generateMetadata` in `src/app/layout.tsx` describes the page with `tenantPreview` (`src/lib/tenant-metadata.ts`, tests `tests/tenant-metadata.test.ts`): title = business name, description = the start of `businessInfo` (else "Bienvenido a <name>"), `og:image` = the logo, else the first active carousel image or service photo (a hosted image is served as a jpg of at most 600 px), `og:url` = the business address, `og:locale` = `es_MX` or `en_US`. Everything follows `Tenant.messageLanguage`, never the request: the WhatsApp preview reader sends no Spanish `accept-language`, so the old text came out as "Welcome to …". The business 404 page uses the same language (`getBusinessTranslationServer` in `src/lib/tenant-language.ts`). `<html lang>` still follows the browser, like the UI. The root domain keeps the NewAigent metadata. WhatsApp caches previews: test a new one with `?v=2`.
- **Portaled modals and drawers**: Any component that uses `createPortal(..., document.body)` (such as `CreditsDrawer`) must explicitly declare `style={{ fontFamily: "var(--font-family-base), system-ui, sans-serif" }}` so it does not lose the tenant's custom typography when escaping the layout.

---


### Save buttons in settings cards
- The save button of every settings card goes on the right (`flex ... justify-end`), the same as `ReminderSettingsCard` and the team forms. Never left-aligned, even in a short card with one field. A status message ("Saved") sits beside the button, on its right side too.
- Check it in the screen: the card's button and the other cards' buttons must share the same edge.

### Form controls (use the shared classes, never a new one)
- Text and number fields use the global class `input` (`src/app/globals.css`). Do not write a field class of your own.
- The main "create" button of a CRM section (Nueva cita, Nuevo servicio, FAQ, carrusel, campañas, equipo) is `btn-primary inline-flex items-center gap-2 min-h-11 sm:min-h-0 shrink-0` with an 18 px icon (ticket #116). `btn-primary` takes its text color from `--on-primary`, so a screen never adds `text-white` to it.
- Dropdowns use `select.input` (or `select-themed`): the same field with a chevron, and hover and focus in the tenant's primary color. A select with no such class is a bug.
- Checkboxes use the class `check-themed` (`src/app/globals.css`): a neutral border when unchecked and the tenant's primary color when checked, 20 px in every card. Do not use `accent-primary` alone: it leaves unchecked boxes gray. A setting that turns something on or off is a checkbox row (label on the left, control on the right); a button is for an action.
- A numeric setting uses `NumberField` (`src/components/ui/NumberField.tsx`): the text stays the person's while they type, so an empty or partial value is never saved as 0 and "01" never appears. Never write `value={Number(...)}` with `onChange` calling `Number(e.target.value)`; that is the bug this component fixes. Its validation is tested in `tests/number-field.test.ts`.
- Two settings in the same screen that ask for a duration use the same control and the same unit style: "Send the reminder (hours before the visit)" and "Minutes before telling the owner" are both a number field.
- Before closing a form change, compare it with a field of a nearby card (same width, same label style, same alignment of its button).

### Status in lists and rows (chats that need a person, WhatsApp)
- Color is never the only signal. Every status has an icon and a word (or an accessible label). Priority colors come from `src/components/admin/whatsapp/helpTone.ts` (`HELP_BAR_CLASS`, `HELP_TEXT_CLASS`, `HELP_COUNT_CLASS`): red for high, amber for medium, and near-black amber text on amber, never gray text on a color.
- **Google's event tones are data, not theme** (#255): the 11 tones of `GOOGLE_EVENT_COLORS` may fill an agenda piece only through an inline style (`paintOf` in `statusStyle.ts`, `OwnColorDot`, the swatches of "Colores de citas"), never as a class, with its text from `textOnGoogleColor` and a thin neutral ring so a light tone shows on white and a dark one in dark mode. Without Google the same pieces use theme tokens only.
- A row has three lines at most: the name, one status line (reason and waiting time, `HelpRowBadge`), and the preview. Do not add a fourth line or a second text tag to the name line; the sidebar is about 320 px wide and tags collide.
- Per-person states that are not the reason of the row (in my charge, the customer wrote again) are icon badges on the avatar, with an accessible label and a tooltip: primary for "in my charge", red with a message icon for "wrote again". The words also appear in the open chat's banner. Do not tint these badges (the audit flags tinted panels).
- A notice that interrupts (the assignment toast) is a small card in the bottom-right corner, shows the name, the reason and one action, closes by itself after 15 seconds and has a close button. It never shows the customer's message.
- Filters are `FilterChip`s above the list: All, Need help (count), In my charge (count). A filter never hides a chat that the priority order would show first.
- The list order is decided in one place: help priority, then the viewer's chats, then other assistants' chats, then unassigned ones, most recent first (`src/lib/chat-order.ts`). A group separator is not used, because it would split the priority levels.
- Check the row at the width of the sidebar, with a long name, with two badges at once, with a light and a very dark tenant color, and in dark mode.
- **The WhatsApp screen on phones** (owner, 2026-12-19, /impeccable): its height uses `100dvh` where supported (`supports-[height:100dvh]:`, with `100vh` first for older browsers; plain `100vh` counts a phone browser's bars and hid the composer); the title sits above the tabs row (see the page pattern below); the open chat has a labelled back button, the bot state shows only as the switch's title below `sm`, and every tap target is 44 px there. Inputs use 16 px text on phones so iOS does not zoom. Every gray border carries a `dark:` variant. It follows the page pattern of the other admin screens: the `text-2xl` title with its 26 px primary icon and gray line ("Conectado: …") on the page, the tabs on their own row, and a bordered frame only around the conversations; the other tabs sit on the page aligned with the title. All four tabs share one card (`bg-white dark:bg-gray-900`, `rounded-xl`, `border-gray-200 dark:border-gray-800`, as `WhatsAppRiskCard`), `text-base` section headings, and a stable scrollbar gutter so the right edge does not move between tabs. On phones the four tabs share the width, each icon with its short name below (`tab*Short`); a phone has no hover, so a tooltip alone never names an icon. A settings window opens as a sheet from the bottom on phones (full width, `safe-area-inset-bottom`, page behind locked) and as a centred card from `sm`. "Colores de citas" (former "Ajustes del calendario", #255) is a card of `/admin/negocio`, two columns from `md`, one on phones. "Mensajes personalizados" is two columns from `lg` (settings left, messages right in the order the customer gets them), each scrolling on its own; one column on phones, with "Cuándo se envían" closed at first so the messages are in view sooner. Checked by `tests/whatsapp-responsive-wiring.test.ts`.

### Charts (dashboard)
- Recharts only for columns over time (`TimeChart`); bar lists and heat maps are HTML (`src/components/crm/dashboard/`). Series take `var(--chart-brand)` (the business color adjusted to 3:1, `chartColorOn` in `src/lib/theme-vars.ts`) and the `--chart-*` neutrals of `globals.css`; never a hex value, a gradient or a second y axis.
- A part that a gray or very dark business color would make look like another one takes a shape too (`look: "hatched" | "outline"` in `TimeChart`): no-show is striped, cancelled outlined.
- Series that differ only in tint must stay apart in dark mode: the light tint (`BRAND_SOFT`) is for the top status, the middle tint (`BRAND_MID`) with a dotted look for the pending part, and an outline for a series that reads as "returning". The dark brand tint never sits on the dark surface alone.
- On phones the admin menu button is fixed at the top-left; a page that scrolls under it keeps a 64 px band (`md:hidden sticky top-0`) so titles do not run beneath it.
- Brand-colored text or icons on a neutral background use `text-[color:var(--primary-text)]` (the color adjusted to 4.5:1), as the panel menu does.
- A hidden data table goes inside a `sr-only` box: a `<table class="sr-only">` keeps its width and makes a phone scroll sideways.
- Which blocks a business sees is decided by `src/lib/dashboard/layout.ts`; a screen never compares the vertical's name.

### Fixed layers inside `space-*` containers (ticket #248)
- A `fixed` layer that is a direct child of a `space-y-*` or `space-x-*` container keeps no margin from it: `src/app/globals.css` clears the container's own axis (`margin-top` and `margin-bottom` for `space-y-*`, left and right for `space-x-*`) with `!important`. Without it Tailwind 3.4 pushed a `fixed inset-0` panel down by the gap (12 px, 24 px) and left a light strip. Limits: a fixed layer with its own margin on that axis would lose it, and `lg:fixed` (fixed only from a breakpoint) is not covered. Guard: `tests/fixed-layers-space-guard.test.ts`.

### No emojis in the UI
- **NEVER** use emoji characters (`📋`, `✅`, `⚠️`, `⭐`, `🚀`, etc.) as UI elements in JSX/TSX.
- All icons must come from `lucide-react`. Always specify the component name, size (`size`) and `strokeWidth` when relevant.
  - Correct: `<AlertTriangle size={16} className="text-amber-500" />`
  - Incorrect: `⚠️ Warning`
- Icon-only buttons must include `aria-label` for accessibility.

### Minimalist style on tenant screens
- Tenant screens (CRM, storefront, login/signup) follow a flat, neutral style, like Claude or ChatGPT. The rules are in `local-utils/minimal-ui/config.js` (auto token swaps and flagged patterns); check with `node local-utils/minimal-ui/audit.js` (read-only).
- No gradients, blur, colored shadows, hover scaling or uppercase labels. The tenant's colors and font are kept.
- To audit or rewrite styles use the `minimal-ui` skill (scripts in `local-utils/minimal-ui/`).
- The dark NewAigent brand pages (landing, legal, billing, 404) are not covered by this style.
- **Run both checks before writing any tenant UI, and again before closing it:**
  - `node local-utils/minimal-ui/audit.js`: decorative style (radius, shadows, uppercase, gradients).
  - `node local-utils/minimal-ui/theme-colors.js`: hardcoded colors. **FAIL** = a brand-like palette color (`green-600`, `emerald-50`, `blue-600`, ...) or a hex value on a tenant screen; exit code 1. **WARN** = red status colors (errors), reviewed by hand. Neutrals (gray, slate, zinc, white, black) are allowed. SVG brand marks are ignored.
  - Both are read-only. Report the output for the files you touched: each FAIL is fixed or justified, each WARN is reviewed.
  - Existing screens have FAILs from before these checks (for example status badges on `(public)/mis-pedidos` and `admin/negocio`). The rule applies to every new or changed line; clean up the old ones when you touch those files.

### Follow the tenant's style (theme in the database)
- **Text on a primary fill**: never `text-white` on `bg-primary`. Use `text-[color:var(--on-primary)]`: `--on-primary` is set with the rest of the theme (`themeColorVars` and `readableTextOn` in `src/lib/theme-vars.ts`, tests in `tests/theme-vars.test.ts`) and follows `readableTextOn` (decision of 2026-11-20, it replaced "white for every tenant" of 2026-11-11): near-black on a light color, white on a dark one. On newy's and doctorgcenter's pink (`#ffaca3`) white read at 1.8:1; dark text reads at 9.87:1. Shared pieces: `src/components/ui/FilterChip.tsx` (filter pills) and `src/components/ui/RadioOption.tsx` (radio rows, 44px tall on phones). `scrollbar-slim` (globals.css) gives a chip row a thin scrollbar in the tenant's primary color. Swept on 2026-11-20: no class list puts `text-white` on a bare `bg-primary` (32 lines moved to `--on-primary`); `tests/ola-23-nov-wiring.test.ts` fails if one comes back.
- Every new page or component of the **public storefront** (`(public)/`) and the **CRM** (`admin/`) must respect the tenant's visual theme stored in the `ThemeConfig` table (`primaryColor`, `secondaryColor`, `accentColor`, `fontFamily`).
- The theme is injected as CSS variables from the tenant layout. Always use `var(--color-primary)` / `bg-primary` / `text-primary` and the configured Tailwind utilities — **never** hardcoded color values (`#16a34a`, `green-600`, etc.) in tenant components.
- In **marketing page** components (`marketing/`), fixed colors are allowed because they do not belong to any tenant.
- If a new component needs an accent color different from the tenant's, it must expose it as a prop or CSS token — not hardcode it.
- The color check is `node local-utils/minimal-ui/theme-colors.js` (see "Minimalist style on tenant screens"). A UI change is not done until it has no new FAIL.
- Before closing any UI change, check and state the result: empty value, long value, dark mode, very light and very dark tenant colors (the white text on `bg-primary` must stay readable), and another vertical when it applies.

### The WhatsApp chats screen and one width per module (ticket #250, owner 2026-12-22)
- **Bubbles**: a sent bubble is a tint of the business color (`bg-primary/25`, `dark:bg-primary/40`) with a thin edge, a received one is neutral (white / gray). No shadows, no gradients, no wallpaper. A piece filled with the business color (unread count, "in my charge", send button, the bot switch when on) takes `PRIMARY_EDGE` and a quote bar takes `PRIMARY_BAR` (`src/components/admin/whatsapp/look.ts`), so a very dark color still shows in dark mode and a very light one still has an outline. Checked on 2026-12-22 with `#0B1020` and `#F5F0A8`, in light and dark mode.
- **One width per module.** A module with tabs uses ONE width and ONE left and right edge in all its tabs. A tab never carries a frame of its own (no `max-w-*`, no `mx-auto` around its content): one tab wide and another narrow reads as two different screens (the WhatsApp module had Conversaciones and Mensajes wide and Confirmaciones and Configuración in a 1120 px frame; the owner caught it on 2026-12-22). If a form needs a reading width, limit the field, aligned to the left edge, never the tab and never centered. When you change one screen of a module, look at all of them together before proposing it.
- **How a page leaves the admin width cap** (`src/app/admin/layout.tsx` wraps every admin page in `max-w-6xl`): the page puts `data-admin-wide` on its root and the layout reads it with CSS alone, `has-[[data-admin-wide]]:max-w-none` (and its padding), so the layout stays a server component and a page that does not put it keeps the cap. `data-chat-open` (only while a phone has a chat open) removes the padding so the chat uses the whole screen. A browser without `:has()` keeps today's frame and the page keeps its old height (`supports-[selector(:has(*))]:h-full`). The WhatsApp page is the only user of these two markers (`tests/chat-layout-wiring.test.ts` fails if another page or component puts one).
- **A choice that saves at once does not share a screen with a Save button** (#255, D7 reversed by the developer, 2026-12-23): "Colores de citas" saves on every choice, so it lives in its own window (Apps → Google), not as a card under the business page's "Guardar Cambios". Its save state sits in the window's bottom bar, never as an empty reserved line under the intro (that line left a 40px gap).
- **The admin frame never scrolls; only `<main>` does** (#255 hotfix, 2026-12-23): the frame in `src/app/admin/layout.tsx` is `relative` and clips with `overflow: clip` (`overflow-hidden` first for older browsers), and its row has `min-h-0`. A hidden `sr-only` input with no positioned ancestor used to grow the document, and a jump to an anchor (`scrollIntoView`, `#section`) then scrolled the window and left the sidebar cut and a black band below. Checked by `tests/admin-shell-scroll.test.ts`.
- **The title row never scrolls sideways**, at any width and in any language: title, "Conectado" (a dot and one word; the number is in `title` and `sr-only`) and the tabs share one row from `md`, and when they do not fit the tabs drop WHOLE to a second row (`flex-wrap`, the tab block `md:min-w-max`). Never `overflow-x-auto` there: what is beyond the edge is not noticed. The list's filter chips wrap with 8 px of room for the same reason.
- **Phone**: the fixed panel menu button sits at left 16 px, 44 px wide; the page title leaves 60 px on the left (`max-md:pl-[60px]`) and the open chat header 64 px (`max-md:pl-16`). The help strip shows priority and wait with words on a second short line (a phone has no hover for `title`). With a chat open the title and tabs hide.
- **Help strip**: one row, the reason cut with an ellipsis, the buttons never cut (`shrink-0`), the full sentence in `title`; on a phone the buttons are 44 px icons with an `aria-label`.
