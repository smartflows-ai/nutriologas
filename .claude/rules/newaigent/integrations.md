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

- **An imported visit never writes to the calendar** (`src/lib/calendar-import-rule.ts`, pure; owner, 2026-11-28). The event belongs to the business: the app copies it and never creates, moves or deletes it, by any path. To create, move or delete an event the caller must say which channel the visit comes from; a visit with channel `IMPORT` stops before credentials are read or Google is called (`calendar-sync.ts`). Cancel, no-show, release, delete, restore, reopen and the clean-up of stuck events all keep the link and the event of an imported visit.
- **"The calendar rules"** (owner, 2026-11-30): an event is hidden from the agenda and from the busy hours only while it is the exact double of a live imported visit. When that visit is deleted or moved in the app, the event shows again and holds its hour. ~~When it is cancelled, the event shows again and holds its hour~~: **reversed on 2026-12-18 by the owner** (plan `importadas-mover-google`, P12): a cancelled visit means a free hour, also an imported one. See the next point.
- **A cancelled visit frees its hour; the cancel color** (P12, owner 2026-12-18; `src/lib/calendar-cancel-rule.ts` and `calendar-cancel-mode.ts`, pure). A Google event does not hold its hour when (a) a visit linked to it (native or imported, not deleted) is `CANCELLED`, or (b) the business chose "Mantener con color", the event's own `colorId` is exactly the chosen color, and no active visit (`PENDING`, `CONFIRMED`) links it, also when painted by hand. Any other color, or no color of its own, holds the hour. Applied in the busy lookup of the bot and the panel (`fetchExternalBusy`, primary calendar only) and in the agenda: (a) hides the event behind the visit's own card; (b) shows an unlinked event on the primary calendar as "Cancelado en tu calendario", which can still be imported (owner, Q26). If the visits cannot be read, nothing is freed.
- **The setting "Al cancelar una cita"** (Apps, Google card, ADMIN only; also a link beside the calendar notice in Citas): "Eliminar del calendario" (the start, as today) or "Mantener con color" with Tomate (`11`), Grafito (`8`) or Mandarina (`6`). The color the business uses for confirmed visits (`googleColorIdFor` of its primary color) is not offered; if the brand changes later and they clash, the window warns (owner, Q27): only visual, because (b) excludes active visits. Before saving, `GET /api/apps/calendar/settings/preview?colorId=` counts the primary calendar's events of the next 4 weeks that would turn free. Stored in the Google `ConnectedApp.metadata` (`cancelEventMode`, `cancelColorId`, `cancelEventModeAt`), no SQL; reconnecting keeps it. Outlook has no setting and keeps deleting. What cancelling does to the event in each mode is the next commit of the same branch.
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
