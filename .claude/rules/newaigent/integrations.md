---
paths:
  - "src/lib/microsoft-calendar.ts"
  - "src/lib/google-calendar.ts"
  - "src/lib/calendar-*.ts"
  - "src/lib/external-calendar.ts"
  - "src/lib/cloudinary*.ts"
  - "src/app/api/apps/**"
  - "src/app/api/upload/**"
  - "src/app/admin/apps/**"
---

> Moved from `CLAUDE.md` on 2026-11-20. Loads only when a matching file is read.

## Meta Integration (Facebook & Instagram)

- **Unified OAuth**: Connects Facebook Pages and Instagram Professional Accounts through Meta's OAuth flow (`/api/apps/oauth/facebook/start` and `/callback`).
- **Required scopes**: `email`, `pages_show_list`, `pages_manage_posts`, `pages_read_engagement`, `instagram_basic`, `instagram_content_publish`.
- **Strict Instagram Professional requirement**: The Meta Graph API **blocks personal Instagram accounts** from publishing via API. The user must:
  1. Switch the Instagram account to a Professional account (Business or Creator).
  2. Link the Instagram account to their Facebook Page in Meta Business Suite.
  3. Reconnect Meta from `/admin/apps` to associate the `igBusinessAccountId`.
- **Automatic publishing with n8n**: The workflow publishes directly to Facebook (`POST /{pageId}/photos`) and Instagram (`POST /{igUserId}/media` -> `POST /{igUserId}/media_publish`).

---

## Microsoft Integration (Outlook Calendar)

- **OAuth flow**: `/api/apps/oauth/microsoft/start` and `/callback` — analogous to the Google flow.
- **Provider enum**: `MICROSOFT` in Prisma's `AppProvider`.
- **Sidebar**: The `/admin/calendario` route requires `providersReq: ["GOOGLE", "MICROSOFT"]` — it is shown if either of the two is connected.
- **Env vars**: `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `MICROSOFT_TENANT_ID` (use `"common"` for multi-tenant).
- **Event writing**: the scope is `Calendars.ReadWrite` (start, callback and refresh). Earlier connections are read-only and must be reconnected; `/admin/apps` shows a notice when the scope is missing. Graph calls live in `src/lib/microsoft-calendar.ts`.

---

## Connected calendar: who owns an event (tickets #189, #198, #210)

- **An imported visit never writes to the calendar** (`src/lib/calendar-import-rule.ts`, pure; owner, 2026-11-28). The event belongs to the business: the app copies it and never creates, moves or deletes it, by any path. To create, move or delete an event the caller must say which channel the visit comes from; a visit with channel `IMPORT` stops before credentials are read or Google is called (`calendar-sync.ts`). No-show, delete, restore and the clean-up of stuck events keep the link and the event of an imported visit. ~~Cancel, release and reopen too~~: **since plan `importadas-mover-google` P12 (owner, 2026-12-18), cancel and release delete or paint it per the business's setting, always with `sendUpdates=none`, and reopen undoes the paint** (next points). Those go through `calendar-cancel-sync-core.ts`, never through `syncCalendarDelete`, which still refuses an imported visit.
- **"The calendar rules"** (owner, 2026-11-30): an event is hidden from the agenda and from the busy hours only while it is the exact double of a live imported visit. When that visit is deleted or moved in the app, the event shows again and holds its hour. ~~When it is cancelled, the event shows again and holds its hour~~: **reversed on 2026-12-18 by the owner** (plan `importadas-mover-google`, P12): a cancelled visit means a free hour, also an imported one. See the next point.
- **A cancelled visit frees its hour; the cancel color** (P12, owner 2026-12-18; `src/lib/calendar-cancel-rule.ts` and `calendar-cancel-mode.ts`, pure). A Google event does not hold its hour when (a) a visit linked to it (native or imported, not deleted) is `CANCELLED`, or (b) the business chose "Mantener con color", the event's own `colorId` is exactly the chosen color, and no active visit (`PENDING`, `CONFIRMED`) links it, also when painted by hand. Any other color, or no color of its own, holds the hour. Applied in the busy lookup of the bot and the panel (`fetchExternalBusy`, primary calendar only) and in the agenda: (a) hides the event behind the visit's own card; (b) shows an unlinked event on the primary calendar as "Cancelado en tu calendario", which can still be imported (owner, Q26). If the visits cannot be read, nothing is freed.
- **The window "Ajustes del calendario"** (Apps, Google card, ADMIN only; also a link beside the calendar notice in Citas; it was "Al cancelar una cita"). **Cancel:** "Eliminar del calendario" (the start, as today) or "Mantener con color" with Tomate (`11`), Grafito (`8`) or Mandarina (`6`). ~~The confirmed color is not offered and a later clash warns (Q27)~~: **superseded by fb-215** (owner, 2026-12-19), see "The visits' color" below; the cancel color only leaves out the visits' color. **Saves on selection, no Save button** (§C v11, owner 2026-12-19; rule `src/lib/calendar-settings-autosave.ts`, pure): every choice is one `PATCH` with the full `{mode, colorId, eventColorId}`, one at a time (while one is in flight only the newest choice waits). The only exception is a new cancel color: `GET /api/apps/calendar/settings/preview?colorId=` counts the primary calendar's events of the next 4 weeks that would turn free; with N > 0, or when it cannot count, the window asks "¿Usar este color?" with Sí and No (No goes back to the stored value); with 0 it saves at once. A failed save goes back to the stored value and says why in the window (`aria-live`); a short "Guardado" replaces the toast. Stored in the Google `ConnectedApp.metadata` (`cancelEventMode`, `cancelColorId`, `cancelEventModeAt`), no SQL; reconnecting keeps it. Outlook has no setting and keeps deleting.
- **The visits' color** (plan §C, owner 2026-12-19; `src/lib/calendar-event-color.ts`, pure). In the same window the admin picks one of Google's 11 colors, or "Sin color: el de mi calendario" (the default: nothing changes). Stored as `eventColorId` in the Google `ConnectedApp.metadata`, no SQL; saved in the same `PATCH /api/apps/calendar/settings` as the cancel setting, checked together (`calendarSettingsInput`: `calendar_colors_same` when both are the same color). Saving only the visits' color does not move `cancelEventModeAt` (`sameCancelSetting`). Used: on every Google create (`syncCalendarCreate` → `createCalendarEvent({ colorId })`: new visits, restore after a delete, and an event rebuilt on a change of modality or email); on reopen in place of the color before (`reopenPaintPatch`, only while our cancel paint is still on; a hand-painted color stays); and on unconfirm (`googleColorChange` returns to it, only over our own confirmed mark). Imported events and Outlook are never painted; events already in Google are not repainted, but an older one reopened or unconfirmed later takes the current color. The old n8n route `POST /api/internal/calendar/create-event` does not use it (known gap).
- **The confirmed color can be chosen** (§C v12, owner 2026-12-19): a third row, "Color de confirmadas", stored as `confirmedColorId` in the same metadata (null by default: "El de mi marca (<name>)", the brand tone below). The three colors (visits, cancel, confirmed) always differ: the confirmed choices leave out the other two, `calendarSettingsInput` refuses a repeat, and a visits' or cancel color chosen equal to the confirmed one moves the confirmed color to the first one still offered (the last choice wins; a moved confirmed color never asks, it frees nothing). One function decides the paint, `confirmedColorFor(primaryColor, colors)` in `calendar-event-color.ts`: the chosen color, else the brand tone; the window names the default with the same function (the settings GET returns the brand color).
- **The brand's confirmed color moves aside** (owner, fb-215, which replaced Q27's block and warning): `googleColorIdFor(primaryColor, confirmedColorExclusions(colors))`, inside `confirmedColorFor`, skips the cancel color in use and the visits' color, taking the next nearest tone (ties: lowest id). A red, black, white or gray brand never paints a confirmed visit like a cancelled one. Computed each time it paints (`syncCalendarConfirmed`, through `confirmedColorFor`); if the settings cannot be read, nothing is excluded and the confirm goes on. Our paint is recognised by its mark (the id we wrote), so a change of settings between confirm and unconfirm is still undone. Confirmed events painted before are corrected the next time the app touches them.
- **What cancelling does** (`cancelActionFor` in `calendar-cancel-mode.ts`, `calendar-cancel-paint.ts`, `calendar-cancel-sync-core.ts`; one path for the panel, the bot and the automatic release): "Eliminar": a native event is deleted with `sendUpdates=all` as before; an imported one is deleted with `sendUpdates=none` (owner: its guests belong to the business), then the link is cleared. "Mantener con color": the event is painted with a PATCH (`colorId` plus the private marks `naCancelledColor` and `naColorBefore`) and keeps its link; a native event also loses the patient from its guests in the same PATCH, `sendUpdates=all` (owner, Q7: the same Google notice as a delete today); an imported one is painted with `none` and keeps every guest. "No vino" stays as before (native deleted in "Eliminar"; nothing in "Mantener"). Every event is on the primary calendar: the import reads only `primary` (owner, 2026-12-19, so there is no search across calendars). A failure is logged and keeps the link.
- **Reopen** (`reopenCore` → `reopenEvent`): an event with our mark gets the visits' color (plan §C), or, with none chosen, its color back (or none), and the marks cleared; a color changed by hand is kept; a native visit's patient is invited again (owner, 2026-12-19). A native visit with no painted event gets a new event, as before. An imported visit never gets a new event (owner, Q24): if its event was deleted, it holds its hour in the app and the card says "Sin evento en tu calendario".
- **Stuck-event clean-up** (`calendar-cancel-sweeper.ts`, every 15 minutes): businesses in "Mantener" are skipped in the query; only visits touched in the last 48 hours and after the business last connected or changed the setting; a Google event is read first: painted by the app → never deleted, link kept; unreadable → left for later; gone → link cleared. Imported visits are never retried (owner, 2026-12-19): their hour is already free. Outlook keeps its retry inside the same window.
- Filter visits that are not imported with `NOT_IMPORTED`, never with `NOT: { bookingChannel: "IMPORT" }`: older visits have a null channel and SQL would drop them. New customers on the home panel and in Newy AI do not count a person who only has imported visits.
- Consent source for an imported visit: `BUSINESS_IMPORT` (the business declares that the patient agreed).
- **Reading Google**: every page of events (`src/lib/google-event-pages.ts`, #198). Outlook is read without paging.
- **An event that was never imported is not a visit** (#210): the agenda labels it "En tu calendario". Screen rules: `agenda.md`.
- Tests: `tests/calendar-import-rule.test.ts`, `tests/calendar-sync-import.test.ts`, `tests/calendar-import-wiring.test.ts`, `tests/google-event-pages.test.ts`, `tests/calendar-cancel-rule.test.ts`, `tests/calendar-cancel-mode.test.ts`, `tests/calendar-cancel-wiring.test.ts`.

---


## Cloudinary Folders

- Single account; the root folder is `newaigent` (constant `CLOUDINARY_ROOT_FOLDER` in `src/lib/cloudinary-root.ts`). Everything belonging to a business lives in `newaigent/<tenantId>/<type>`: `logo`, `products`, `carousel`, `campaigns` and `temp` (the banner's temporary overlay).
- The signup logo is sent together with the form (multipart: `payload` and `logo`) and `POST /api/tenants/register` uploads it to `newaigent/<tenantId>/logo` after creating the business. There is no `signups` folder; `POST /api/upload/public` was removed.
- `render-post-banner` requires `tenantId` (400 if missing). One-off scripts: `local-utils/rename-cloudinary-root.ts` (renamed `nutriologas` to `newaigent`) and `local-utils/remove-cloudinary-signups.ts`.
- Renaming a folder in Cloudinary changes the URLs of everything it contains: any URL stored in the database stops working.
