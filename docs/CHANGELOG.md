# Changelog

All notable changes to Presto AI are documented here.

Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

> Note of 2026-12-06: the six sections below that name a pull request are merged and in production. The older sections keep the "[Unreleased]" label they were written with; it is a label of this file, not their state.

## 2026-12-28 — Dashboard by business type (branch feat/dashboard-por-vertical, pull request open, not in production)

### Deployment notes (for the production release)
- Schema: no change on this branch (no `prisma/` file differs from `main`, no new `prisma/sql` folder). The dashboard only reads columns that earlier migrations created. Those must already be in production before this code ships: `21-patient-intake` (`appointments.modality`), `27-appointment-soft-delete` (`deletedAt`), `28-help-requests` (`whatsapp_chats.helpReason`, `helpPriority`), `30-whatsapp-ban-prevention` (`appointments.bookingChannel`, already read by the calendar import on `main`), `39-shared-spaces` (`resources`, `product_resources`), `40-confirmation-facts` (`confirmationRequestedAt`, `customerConfirmedAt`, `autoReleasedAt`). `docs/STATUS.md` records production for 21, 27, 28, 39 and 40; for 30 it has no dated record and must be checked read-only before the release.
- Environment variables: none new.
- n8n and WhatsApp bot: no change; nothing to paste into n8n.
- Dependencies: `recharts` 3.x and `react-is` 18.x (`package.json`, `package-lock.json`). Only the dashboard and `CampaignMetrics` import Recharts.
- Rollback: revert the merge commit. No data is written or changed by this feature.
- Verified: `tsc --noEmit` passes; dashboard, import, time-zone and soft-delete tests pass (104 tests in that group); browser check on the local demo (see `docs/STATUS.md`). Full-suite and production build results are recorded in the pull request.
- Open items, not blocking: the Newy AI "new customers" tool still uses the older rule; Outlook calendar import is not built.

### Added

### Added
- `/admin/dashboard` shows the blocks of the business's vertical profile (`src/lib/dashboard/layout.ts`): appointments (tiles, status over time, new and returning, confirmation funnel, busiest hours, services, booking channel), with modality for health, species for pets, lead time for travel and space occupancy for service businesses; a store block for businesses with orders; a WhatsApp block (chats that need help by reason, messages, the hours customers write) when WhatsApp is connected. A business with none of them reads why.

### Changed
- Dashboard review: the busiest-hours map no longer overflows on a very long WhatsApp history (it took the min and max of every message as arguments, which failed from about 100k messages). Regression test in `tests/dashboard-metrics.test.ts`.
- Dashboard fixes (review of the local demo): the "Pedidos vendidos" tile (paid, shipped or delivered in the period) is no longer confused with "Orders to prepare" (all paid, not yet shipped); the store tiles form one row of five from desktop; the status and returning charts use tints that stay visible in dark mode; on phones a band keeps the menu button clear of the title. Guard: `tests/dashboard-store-layout-wiring.test.ts`.
- Dashboard, one rule for past visits: a visit of a day already gone that is still pending or confirmed is left out of every number (totals, status, rates, customers), native or imported alike, until someone closes it. Until then it shows in "Citas pasadas sin cerrar". Cut at the start of the business day (`countedVisits` in `src/lib/dashboard/customers.ts`).
- Dashboard, past visits: "Hoy necesita atención" has a counter "Citas pasadas sin cerrar" (pending or confirmed visits of the last 30 days before today, imported ones included), linked to the agenda. Nothing changes a status by itself: the team closes them.
- Dashboard, customers: "Customers" and "new in period" follow the same rule as visits. A customer whose only visits are imported and unconfirmed is left out; a customer whose account was made in the period with no counted visit before it is new.
- Dashboard, imported visits: a visit copied from Google Calendar is left out of every number until someone confirms it (its "to confirm" count, the upcoming list and the totals). A patient whose first visit is imported counts as new, like any other first visit.
- Dashboard review (calendar and WhatsApp integrations): a pet business visit with no pet (an imported Google event has none) no longer counts as a pet; WhatsApp message counts leave out group chats and broadcast lists.
- Dashboard order: "Needs attention today" (appointments to confirm today, chats that need a person, orders to prepare) and "Upcoming appointments" (next 7 days) come first. Plain-language labels; the heat map shows 8 to 22 h and widens for earlier or later visits; the legend shows each status count; the confirmation card shows stage percentages.
- Empty period: one message with the next step instead of six zero tiles.
- Period select has a name attribute (fixes the browser form-field warning).
- Large histories: the first-visit date is computed with a reduce, not a spread of every patient (no argument-limit error).
- Days, hours and ranges are read on the business clock (`Tenant.timeZone`), not the server's.
- Store revenue counts paid, shipped and delivered orders; before, only paid ones.
- Recharts 2.15 to 3.x (with `react-is` 18). Chart color is the business color adjusted to 3:1 on the card, in light and dark mode. Appointment states use brand tones and grays, as the agenda does.

### Fixed
- Appointment volume counted the personal events of the connected Google or Outlook calendar and cancelled visits; it now reads the business's visits.
- "All time" drew only the last 90 days.
- The subscription notice was Spanish only.
- With a very light or very dark business color, the name, the active item and the credits line of the panel menu could not be read; they now use the color adjusted to 4.5:1 (`--primary-text`), on every panel screen.

### Performance
- The dashboard reads only the visits of the period and the one before; each person's first visit comes from a grouped query.
- The chart library loads after the page: first load of the dashboard 187 kB (277 kB on main).

### Tests
- `tests/dashboard-period.test.ts`, `tests/dashboard-metrics.test.ts`, `tests/dashboard-layout.test.ts`; `tests/theme-vars.test.ts` and `tests/calendar-import-wiring.test.ts` updated.

## 2026-12-23 — A handled chat reopens its alert on any real message from the patient (branch fix/help-alert-system-review, PR to main)

### Added
- After a chat is marked handled, any written message from the patient reopens the alert and the "Escribió de nuevo" marker, with the bot on or off (`customerWroteAboutHelp` in `src/lib/help-state.ts`; `detectUnanswered` after 10 minutes without a reply). Only an acknowledgement alone ("gracias", "ok", "va", "listo", "perfecto"), a reaction or a file alone stays quiet (`reopensHandledChat` in `src/lib/help-follow-up.ts`). Follow-up phrases ("¿ya me contestaron?") count as text and reopen.
- n8n Bot Agent rule, delivered in `n8n/docs/cambios-n8n-2026-12-23-escalacion.md`: after a hand-off, a new question about whether the patient was attended makes the agent call `request_human_help` again. Pending: the owner pastes it by hand.

### Changed
- A request with the same priority as the open one, or a lower one, returns the same state: nothing is saved and nobody is told. Before, a same-priority request with another reason replaced the reason (as on `main`). A reason the server raised (`booking_limit`, `unsupported_media`, `opted_out`) therefore stays final even when the 15-minute job raises another reason of the same priority.

### Fixed
- A thank-you alone no longer reopens a handled chat. A chat paused as `owner_reply` can be reopened again: before, only a follow-up phrase did, and "necesito cambiar mi cita" never reopened.
- `pg` is in `dependencies` (`src/lib/db.ts` imports it at runtime); the lockfile is regenerated from `package.json`, which reclassifies several Prisma entries as `devOptional`.

### Tests
- `tests/help-reopen-after-handled.test.ts` (new), `tests/help-follow-up.test.ts`, and changes in `tests/help-state.test.ts` and `tests/help-requests.test.ts`.

## 2026-12-18 — Marking a chat handled no longer brings the same alert back (branch fix/help-resolve-no-repeat, PR to main pending)

### Fixed
- Marking a chat as handled without writing a reply made the owner or assistant get the "customer without an answer" alert again after each marking: the 15-minute job saw the chat with no help state and the customer's message still last, and opened a new request. `resolvePatch` now stamps `helpResolvedAt` (`prisma/sql/44-help-resolved-at`, nullable, not applied to production yet), and `detectUnanswered` ignores a customer message that is not newer than that time. A message written afterwards still opens a request; a chat never marked handled behaves as before. Found in the executions of the reminders workflow (runs of 20:06 and 21:51 raised 6 alerts each, the runs between raised none).

## 2026-12-17 — Every message to the patient is the business's own (branch fix/record-sent-messages-in-chat)

### Fixed
- With the release off, the Confirmaciones rows no longer promise a deadline (the row's time comes from `deadlineShown`, never a stale stored one), the Mensajes preview and the customized count leave out the deadline sentence, and the reminders section description no longer says the slot is released.

### Added
- The business chooses whether an unconfirmed visit is released: "Liberar la cita si no confirma" under "Pedir confirmación". Off: the reminder asks to confirm with no deadline and nothing is cancelled by itself (the team confirms or releases by hand in Confirmaciones).
- A switch per notice the panel sends (visit confirmed, moved, cancelled), under each message in "Mensajes personalizados"; the bot's reply to the patient's own "sí" is always sent.
- SQL 42 now adds ten columns (the four switches default to true, so every business behaves as today).
- New tab "Mensajes personalizados" (`/admin/whatsapp`, next to "Configuración IA"): a timeline of the messages the patient receives and a side panel to edit one text, with tags, live preview, one-click fixes and "restore default". Replaces the "Mensajes al cliente" card.
- Five new customizable texts: the confirmation notice (`confirmedTemplate`), the moved notice (`movedTemplate`), the neutral cancellation notice (`cancelledTemplate`), the deadline sentence of the confirmation (`deadlineNoticeTemplate`) and a thank-you after "Atendida" (`completionTemplate`, switch `completionMessageEnabled`, off by default). New tags `[Mascota]` and `[Enlace para agendar]` (the latter only in the thank-you).
- Thank-you message (`src/lib/thanks-message.ts`, `notifyThanksFromPanel`): sent once, as a transactional message, within 24 h of the visit, skipped when the patient has a future active visit, no phone, or opted out.
- `prisma/sql/42-customer-texts` (six nullable/default columns on `tenants`). NOT applied to production.

### Fixed
- The thank-you skip for a patient with a future visit looked the visit up by `patientKey` only; a visit with none stored ignored it. It now uses the key of the phone (found testing on the demo environment).
- The reply to a customer's SI (`bot/confirm`) never filled the customer's first name, so a business's own "cita confirmada" text with the name tag lost it without notice. It now fills it. Found by the five-vertical matrix that imitates the chat workflow's call order (149 checks, local environment with a fake WhatsApp; no real n8n run).

### Changed
- The request to confirm is separate from the deadline sentence; a confirmation text no longer needs `[Hora límite]`. A saved text that carries it is still sent whole (compatibility).
- "Pedir confirmación" uses the business's own reminder text when valid (default otherwise) plus the short request.
- Every notice (confirmed, moved, cancelled) uses the business's own text when it can be sent; otherwise the default.

## 2026-12-17 — What the app sends to a patient shows in the conversation (branch fix/record-sent-messages-in-chat)

### Fixed
- "Pedir confirmación", the automatic reminder, Confirmar, the confirmations of the Confirmaciones tab and the moved and cancelled notices reached the patient but never appeared in the chat of `/admin/whatsapp`. They are now written into the history when they are delivered (`src/lib/messaging/chat-log.ts`), also the ones held for quiet hours and sent later. The bot is not paused and nothing is duplicated when the provider's copy arrives.

- "Pedir confirmación" ignored the business's own reminder text and always sent the language default. It now sends the business's text when it has a valid one (default otherwise), then the short request to reply, with no deadline (`requestConfirmationText`, `src/lib/reminder-actions.ts`). A text with `[Ubicación]` is filled in once, with no second place line; a text that renders to nothing falls back to the default. Without an own text the message is identical to the old one (3240 combinations compared: languages, modalities, zones, minors, with and without address).

### Tests
- New: `request-confirmation-text` (11 cases). Checked on a local copy with a fake WhatsApp in five verticals (health, veterinary, services, tourism, store): default, own text, own text with the place tag and an invalid saved text, 100 checks.
- New: `messaging-chat-log` (what is and is not recorded, the held message, a repeated key, a failing history, the 52 and 521 chat, the bot left untouched). Checked on a local copy with a fake WhatsApp: the button, the echo of the provider's copy, a chat stored under the 52 form, Confirmar and a failed send.

## 2026-12-16 — Confirmation is read from facts, not from the visit status (PR #238, not merged)

The bot books a visit as `CONFIRMED` before the customer answers, so the panel said "Confirmada" for visits nobody had confirmed.

### Added
- `Appointment.confirmationRequestedAt`, `confirmationDeadlineAt` and `timeSetAt`, in `prisma/sql/40-confirmation-facts` (additive; it runs on the database before this code, and again after the deploy). Not applied to production yet.
- The agenda shows Confirmada, Esperando respuesta or Agendada, and offers "Pedir confirmación".
- A confirmed visit's event takes the business's color in Google Calendar, or the category "Confirmada" in Outlook.

### Changed
- A visit is released only past the deadline its customer was told. No deadline is stated when there is no time left to answer outside the quiet hours.
- A plain "sí" confirms every visit of that number that is waiting for an answer.
- Counters, "Mis citas", Confirmations, the history and the Newy AI summary count a confirmation only when there is one.
- "Confirmar" sends its WhatsApp only for a visit still to come.

### Fixed
- A moved visit gets its reminder again: the send key now includes the visit's time. Before, nothing left and the visit could be released.
- Release and confirm are conditional writes, so they do not overwrite each other.

## 2026-12-07 — Minors when booking, a policy per business, ticket #177

### Added
- `Tenant.minorsPolicy` (`ALLOWED` by default, `WITH_COMPANION`, `NOT_SERVED`) and `Appointment.companionName`, in `prisma/sql/38-minors-policy` (additive, applied to the database before this code). A minor is under 18, the same for every business.
- The owner picks the policy in "Negocio" (only when the business books visits).
- The bot: `bot/book` asks the age that is missing, asks first name and surname of the adult companion (`companionName`), or hands the chat to a person and books nothing (`minors_not_served`, a new server-only help reason that pauses the bot). `bot/context` asks the age of a registered patient without it when there is a policy.
- The public booking page shows the notice and the companion field, or the "not served" message; the server decides and the public answer never carries the companion.
- The panel and the import warn and never block a minor; a companion written as a phrase ("su mamá") is refused there too, as on the bot and the web. The agenda card shows the companion and "Edad sin registrar".
- Reminders and confirmations carry the companion line, or a general line for a visit without age under `WITH_COMPANION`.

### Tests
- New: `minors-policy`, `minors-bot`, `minors-web`, `minors-panel`, `minors-messages`, `minors-settings`, `minors-import`. Updated: `import-rows` (the clean row has `companionName`), `ola-23-nov-wiring` (`intakeNeeds(known, bot.minorsPolicy)`).

## 2026-12-06 — WhatsApp files on for every business, ticket #213 (PR #214)

### Changed
- There is no list of businesses for the WhatsApp files (#182) and the webhook without the file (#154): every business is on by existing, with no variable and no redeploy. The list functions and their server variable are gone.
- The webhook never carries the file, for any business. A new or reconnected line is born without it; the 15-minute round applies it once to every connected line not yet marked and restarts it once. `decideWebhook` keeps its other answers (line not connected, no address, no secret, tries used up).
- Keeping files depends on one fact of the platform, whether the store is configured (`mediaStoreConfigured`). Without it sync notes nothing, nothing is fetched or retried, and the bot does not promise the 30 days.
- The panel routes answer for every business, still with the chats permission and the session's business. The round's retries read the rows of every business.

### Tests
- A guard that nothing in `src/`, `tests/`, `.claude/rules/`, `docs/STATUS.md` or `docs/CODEMAPS/` names the list. Updated: `wa-media-wiring`, `wa-webhook-rev`, `wa-media-purge`, `wa-media-ingest`, `wa-media-storage`, `wa-media-rules`.

## 2026-12-04 — Calendar events are not visits, ticket #210 (PR #211)

### Changed
- In `/admin/citas` an event of the connected calendar that was never imported carries no visit status: it reads "En tu calendario", or "Cancelado en tu calendario" when the calendar cancelled it. New chip "En tu calendario (N)". `TOTAL` and the status chips count and list visits only; "Todas" counts visits and events (`src/lib/agenda-calendar-rows.ts`). Nothing is stored: the two statuses live only in the agenda's answer.

### Tests
- `tests/agenda-calendar-rows.test.ts`.

## 2026-12-03 — Address text and map point, ticket #206 (PR #208)

### Added
- In Negocio, the address as customers read it and the exact point on the map are two separate things. Picking a suggestion saves the point and fills the text only when it was empty; editing the text keeps the point; "Quitar punto" keeps the text. A map with a pin that can be dragged (`MapPointPicker`, `src/lib/address-point.ts`). A notice that does not block when a business with premises has an address and no point.
- Browser key `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY`, separate from the server key; without it the map does not show and the rest works. The page policy opens to two exact Google Maps hosts.

### Tests
- `tests/address-point.test.ts`, `tests/address-point-wiring.test.ts`, `tests/maps-browser-guard.test.ts`.

## 2026-11-30 and 2026-12-01 — Import from the calendar, tickets #198, #189, #201 and #207 (PR #202, #203, #204, #205, #209)

### Added
- "Citas → Importar desde tu calendario" (`/admin/citas/importar`, #201): reads the business's Google Calendar, shows each event as a row and turns the reviewed rows into visits. Routes `/api/admin/import`, `/events` and `/status`; permission `appointments.import` for owner and staff. On for every business with bookings and Google Calendar connected, with no server switch (PR #205).
- Rule "an imported visit never writes to the calendar" (#189, `src/lib/calendar-import-rule.ts`): booking channel `IMPORT`, consent source `BUSINESS_IMPORT`, and a label on the visit card.
- Sign-up and staff creation refuse the app's internal placeholder addresses (PR #205).

### Changed
- The agenda, the calendar view and the bot's busy hours read every page of Google events (#198, `src/lib/google-event-pages.ts`); before, everything past event 100 of a month was missing without an error.
- An event is hidden from the agenda and the busy hours only while it is the exact double of a live imported visit.
- The import screen works on any touch screen (#207): 16 px fields and 44 px targets unless a mouse is used on a wide screen.

### Fixed
- The same event imported twice at once leaves one visit.

### Not included
- Outlook: no import and no paging. No database change in any of these.

## 2026-11-27 — The webhook stops carrying the file, ticket #154 (PR #195, PR #196)

### Changed
- For a business on `WA_MEDIA_ENABLED_TENANTS` the WhatsApp webhook no longer carries the file, so the workflow never receives it. The 15-minute round applies it by itself and restarts the line once so the connection reloads its webhook (`src/lib/wa-webhook-rev.ts`). A business off the list keeps the webhook with the file.
- The production origin of #182: the app asks the connection for a file by its message key, at arrival (up to 3 MiB within 6 s) or in the round.

## 2026-11-27 — WhatsApp files in the panel, ticket #182 (PR #188)

Live since 2026-11-27: SQL 36 is applied to the real database and the feature is on for the businesses on a list (`WA_MEDIA_ENABLED_TENANTS`).

### Added
- Tables `whatsapp_media` and `whatsapp_media_trail` (`prisma/sql/36-whatsapp-media`, with row level security on).
- Rules for a chat file (`src/lib/wa-media-rules.ts`): 16 MB per file, 30 per contact per business day, 1 GB per business and for the platform, destruction 30 days after arrival, hide and restore with a trail, view once never stored, safe types read from the bytes.
- Private store door (`src/lib/wa-media-storage.ts`, S3 protocol, key limited to the store) and two pinned packages for it.
- Ingest, data layer, clean-up and access rule (`wa-media-ingest`, `wa-media-data`, `wa-media-purge`, `wa-media-access`, `wa-media-summary`).
- Routes `GET /api/apps/whatsapp/media/[id]` (5-minute signed link), `POST .../hide` and `.../restore`.
- Chat screen components in `src/components/admin/whatsapp/media/` and 30 texts in `crm.whatsapp.media`.
- Server variables `WA_MEDIA_ENABLED_TENANTS`, `WA_MEDIA_PLATFORM_MAX_BYTES` and five `WA_MEDIA_STORE_*`.

### Changed
- `GET /api/apps/whatsapp/messages` returns `media` per message; deleting a chat marks its files for destruction; `reminders/run` ends with the file clean-up; `whatsapp/sync` notes the file of a message for a business that is on.
- The line stored for a message (`messageContentOf`): view once has its own markers, a video or document keeps its caption, the round video note is "[Video]", and a text inside a disappearing-message wrapper is read as text.
- `bot/media`: one more line in the reply for a business that is on; view once and the round video note count as files.
- Page policy: the origin of the private store is added to `img-src` and to a new `media-src`.

### Not included
- The production origin that asks the WhatsApp connection for the file: it shipped the same day in PR #195 (section above).

## 2026-11-25 — Google sign-in switched off (PR #184)

### Changed
- Google sign-in is commented out, not deleted: the `GoogleProvider` in `src/lib/auth.ts`, the button of `/login` (it was already hidden by `GOOGLE_LOGIN_ENABLED = false`) and the button of `/registro` (it was always shown). `/api/auth/providers` lists only `credentials`, and `/api/auth/signin/google` no longer starts anything (it goes back to `/login`). Reason: ticket #151 (a new customer who signs in with Google could be saved in a business other than the store they came from) is not confirmed, so the entry point is closed until it is fixed.
- Customer sign-up is closed too: `/registro` answers a real 404 (there is no `page.tsx`; the original form is kept in `src/app/(auth)/registro/SignupForm.tsx`, rendered by no route. A page that only called `notFound()` answered 200, because `(auth)/layout.tsx` wraps pages in `Suspense`) and `POST /api/auth/register` answers 404 and creates no user (the original handler is a comment in the same file), so an account cannot be made by a direct POST. The "¿No tienes cuenta? Regístrate" link of `/login` is commented out (it was already hidden by `REGISTER_LINK_ENABLED = false`). Consequence decided by the owner: a new customer cannot create an account on the web, so cannot pay the cart or open "Mis citas" and "Mis pedidos"; `/carrito`, `/checkout`, `/mis-citas` and `/mis-pedidos` send a visitor without a session to `/login`, which now has no way to sign up (open question, not decided here).
- Not touched: email and password sign-in, and the Google Calendar and Facebook connection of the owner (`api/apps/oauth/*`, a different flow). The `signIn` callback branch and the adapter stay as they are (dead code while the provider is off).
- To turn it back on: restore the import and the provider in `src/lib/auth.ts` and the two buttons. Fix #151 first.

### Tests
- `tests/google-signin-disabled.test.ts` (no active provider, no button, credentials intact, Calendar flow intact) and `tests/signup-disabled.test.ts` (page 404, API 404 with no user created, no active link to `/registro`, nothing else calls the register API, login, `/recuperar` and business sign-up intact).

## 2026-11-24 — WhatsApp disconnect in two steps (PR #185)

### Changed
- Disconnecting WhatsApp is two steps: the logout answers at once and the row is marked `disconnecting`; the screen then checks every 3 seconds (at most 2 minutes, from the click only) and deletes the instance and the row once Evolution reports the session closed. A failed delete keeps the row, marked `disconnect_failed`. Nothing resumes when the screen is opened again (`src/lib/whatsapp-disconnect-service.ts`, `src/lib/whatsapp-disconnect.ts`).
- The connect modal moved to `src/app/admin/apps/WhatsAppConnectModal.tsx`: three numbered steps with icons, a larger QR, and an accessible dialog (named close button, Escape closes it).

### Fixed
- A missing Evolution instance is treated as already removed, so its row can be cleared.
- The owner number is read again (up to 3 times) when the instance opens without it.
- Disconnect errors name the cause: a timeout while waiting has its own message.

### Tests
- `tests/whatsapp-disconnect.test.ts`, `tests/whatsapp-owner-phone.test.ts`, `tests/progress-label.test.ts`, updated `tests/evolution-adapter.test.ts`.

## 2026-11-24 — #146 session vs host (PR #183)

### Fixed
- #146: the session cookie has `Domain=.newaigent.com`, so a session of business A opened the panel and the store of business B under B's URL. The host's business (`resolveTenantSlug`, subdomain or `customDomain`) is now compared with `session.user.tenantId` (`src/lib/tenant-host-guard.ts`, data in `tenant-host-guard-data.ts`). On another business's host the access kind is `other_business`: the NextAuth `session` is empty (`{}`), so every route and page that reads the session sees no user (session-first routes use the host; the store shows the visitor as signed out). `/admin` (`requireCrmSession`) redirects to `https://<slug>.newaigent.com/admin` of the session's business (never the custom domain: the cookie is not sent there); `requirePermission` answers 403. The root domain, `www` and `localhost` are not compared. A business that cannot be read fails closed. The local redirect only keeps a numeric port from the Host header.
- Not changed: one session per browser (option B) and blind cross-subdomain POSTs.

### Tests
- `tests/tenant-host-guard.test.ts` (21 cases: same, other, custom domain, root, localhost, no business, unknown host, redirect without loop, forged port, wiring) and a case in `tests/account-state.test.ts`. Manual production plan: `docs/qa/146-sesion-vs-host.md`.

## 2026-11-24 — WhatsApp disconnect (PR #180)

### Fixed
- Disconnecting WhatsApp in `/admin/apps` removes the Evolution instance too (logout with the instance token, best effort, then delete with the global key). The app row is deleted only when Evolution confirms the removal (or 404 = already gone); any other error keeps the row and the button shows an error. Server action `disconnectApp` and `DELETE /api/apps/[provider]` share `disconnectWhatsAppLine` (`src/lib/whatsapp-disconnect-service.ts`). The endpoints come from third-party docs and are pending a check on a test instance.

### Tests
- `tests/whatsapp-disconnect.test.ts` (7 cases, injected fetch). The full suite has 23 failures that already exist on `main` (`n8n-p0-nodes`, `person-request`), not part of this change.

## 2026-11-22 — wave of 2026-11-23 (PR #137)

### Fixed
- #128: a registered patient whose stored name has no surname is asked for it before booking. `bot/context` sends `patient.name: null` and `intake.askName: true` (`contextPatientView`, `intakeNeeds` in `src/lib/patient-intake.ts`), so the current prompt asks for it and `bot/book` no longer answers `full_name_required` after the patient confirmed their data. No n8n change.
- #127: changing the business time zone in `/admin/negocio` lists the future pending and confirmed visits that will read another hour (and those that fall outside the hours) and saves only after the owner ticks the box. `PATCH /api/tenants/business` answers 409 `time_zone_shift_unconfirmed` otherwise. A saved zone that does not tell the hour of the address shows a notice with "Usar la zona de la dirección"; names with the same clock all year (Monterrey and Mexico City) do not count (`sameClock`). Visits and calendar events are not moved. New routes `GET /api/tenants/business/time-zone-impact` and `GET /api/tenants/business/time-zone-check` (owner only).
- #127: the default reminder, cancellation, reply to SI and owner confirmation name the business zone ("02:30 p.m. (hora de Monterrey)"). A caller with no zone drops the tag and its parentheses.
- #74: the reply to SI and the owner's confirmation (Confirmaciones, Confirmar in Citas, a move from the panel) add the business address with its directions link for an in person visit, like the reminder.
- #74: two periods typed after a tag ("[Hora límite]..") are sent as one. The settings card and `PATCH /api/tenants/reminders` flag them (`template_double_period`) with a "Dejar un solo punto" fix. The send-time check is unchanged, so a stored text with ".." never falls back to the default.
- #129: `POST /api/internal/bot/help` refuses `person_requested` only when the customer's current turn is a booking for someone else (daughter, name, age, own number) with no explicit request, named person or complaint; it answers `not_requested`, does not pause the bot and tells nobody. Anger and named people still hand off, as in production.
- The text on the business primary color is readable: `--on-primary` is dark on a light color and white on a dark one (`readableTextOn`); it replaces the 2026-11-11 "always white" rule (1.8:1 on newy's and doctorgcenter's pink, 9.87:1 now). The 32 class lists with fixed white text on `bg-primary` use `--on-primary`.
- `/agendar`: the optional email label no longer carries "*".

### Docs
- n8n changes to paste by hand: `n8n/docs/cambios-n8n-2026-11-23.md` (zone next to each time, tool messages, no hand-off promise after `raised: false`; production workflow only, stage is not used).

### Tests
- `tests/time-zone-change.test.ts`, `tests/template-double-period.test.ts`, `tests/help-person-check.test.ts`, `tests/ola-23-nov-wiring.test.ts`; new cases in `patient-intake`, `time-zone-tag`, `location-line-text`, `theme-vars`. The suite passes (1181 tests).

## [Unreleased] — items a person handles (branch `feat/item-staff-handoff`)

### Added
- Each product or service can be handled by a person, chosen per item: the bot passes the chat to the team ("Necesitan ayuda", reason `item_inquiry`) and the website offers the WhatsApp question instead of selling or booking it. Two modes (with or without details).
- "Nueva cita" in the header of a WhatsApp chat opens the visit form over the conversation with the number and the asked item filled.

### Tests
- `tests/item-handoff.test.ts`, `item-handoff-store.test.ts`, `item-handoff-wiring.test.ts`, `chat-appointment.test.ts`.

## [Unreleased] — 2026-11-20 (third round)

### Changed
- Messages the owner sends from the panel no longer wait for the typing pause (1.5 to 8 seconds). Only the bot's replies keep it (`typing` option in `sendOutbound`, the gateway and `sendWhatsAppMessage`). The internal send route used by n8n sets it.
- "Reactivar mensajes" is confirmed inside the screen with a checkbox ("Confirmé con el paciente…") instead of the browser's confirm dialog. The button stays disabled until it is ticked.
- The business send switch in "Estado del envío de WhatsApp" is a checkbox row, like the reminders card. Its label is "Envíos de WhatsApp de este negocio"; unchecking pauses every outgoing message of the business.
- Checkboxes of the WhatsApp status card, the reminders card and the reactivate band use the shared class `check-themed`, so unchecked boxes show the neutral border and checked boxes take the tenant's primary color (`accent-primary` only painted the checked state).
- The schedule header has one calendar entry point: the sync state with the account ("Google Calendar sincronizado" or "Outlook Calendar sincronizado", a link to App Store) or "Conectar calendario" when nothing is connected. The separate "Integrations" and "Connect Google Calendar" buttons are gone. Refresh and "Nueva cita" are at the right; "Nueva cita" is the last one.
- The service duration tag in Products is neutral gray, as the appointment tags in the agenda.

### Fixed
- The "Asignar a" label in the help band no longer wraps onto two lines.
- Production database check (read-only, 2026-11-20): migration `prisma/sql/35-message-key-drop-global` is applied (the global `keyId` index is gone). The order against the deploy of PR #134 was not verified.
- The "Saved" message of the sending switch sits beside the checkbox, on the same edge.
- `.env.example` names the internal key `INTERNAL_API_KEY`, the name the code reads (it said `INTERNAL_API_SECRET`).

### Tests
- `tests/messaging-typing.test.ts`, `tests/reactivate-confirm-wiring.test.ts`, `tests/wa-risk-card-wiring.test.ts`. The suite passes (1153 tests).

## [Unreleased] — 2026-11-20 (second round)

### Fixed
- The WhatsApp screen showed "Conectado:" with no number: the screen now fills a missing line number from Evolution and saves it; an open connection event also saves it; with no number the header reads "Conectado".
- A message did not show in a chat when both numbers of the conversation are on the platform (the other business had stored the same WhatsApp id first). Message ids are now unique per business. Migration `prisma/sql/34-message-key-per-tenant` is applied to production; `prisma/sql/35-message-key-drop-global` goes after this code is deployed.

## [Unreleased] — 2026-11-20

### Fixed (QA of PR #130: opt-out, quiet hours, agenda)
- Opt-out detector: complaints ("no me escribieron el link", "el doctor ya no me escribió") and one-item requests ("no me manden la ubicación") no longer count as a request to stop messages.
- A detected opt-out now lands in "Necesitan ayuda" (new reason `opted_out`) and the chat offers **Reactivar mensajes**, which records who confirmed it with the patient and when. The bot switch can no longer lift an opt-out. New migration `prisma/sql/33-chat-messaging-reactivation` (two nullable columns): **applied to production on 2026-11-20** after a verified backup, tested first on a throwaway copy.
- A reminder held for quiet hours no longer goes out after its confirmation deadline (the visit was released minutes after the patient got it), and the messaging service no longer holds a reminder the reminder job decided to send.
- The reminders card refuses a setup where, with the business hours, a reminder would go out inside the quiet hours (error with an example time; the API answers `reminder_in_quiet_hours`).
- The agenda "Opted out of WhatsApp" badge now matches visits stored as `+52…` or `52…` (it compared raw digits with a broken `/D/g`).
- Cancelling a visit from the agenda: the calendar removal and the patient notice run at the same time, and the button shows a spinner and "Cancelando…".
- A bot reply the policy stops on purpose (opt-out, kill switch, paused number) now answers 200 with `blocked: true` on `/api/internal/whatsapp/send`, so n8n no longer sends the owner a false "bot failure" alert or marks "Respuesta no entregada"; sync does not store a bot reply for an opted-out chat.
- `bot/help` and `bot/handoff` refuse the `opted_out` reason: only the inbound detection raises it.
- n8n changes for the team to paste by hand (duplicate replies, opt-out race, webhook JWT): `n8n/docs/cambios-n8n-2026-11-20.md`.

### Changed (docs)
- CLAUDE.md and this file said migrations 30, 31 and 32 were not applied; a read-only check on 2026-11-20 shows all three in the real database and an empty `migrate diff`.

## [Unreleased] — 2026-11-19

### Added (WhatsApp continuity: panel notices, paused-line banner, permission badges)
- Cancelling or moving a visit from the panel now tells the patient (same cancellation text as the release; the new time for a move). Both go through the messaging policy, keyed per visit.
- A paused line (or a business or global kill switch) shows a notice at the top of the panel, so the owner learns it without WhatsApp.
- The agenda shows a neutral badge with an icon and a word when a visit has no WhatsApp permission recorded, or when the patient asked not to receive messages (`src/lib/whatsapp-permission.ts`).
- Still open: bot replies from n8n, and the paused-line notice in WhatsApp (the owner's alerts also stop while the line is paused).

### Added (WhatsApp anti-ban core: one send path, policy, delivery rules, circuit breaker, status card)
- One send path for every outbound WhatsApp message: `sendWhatsAppMessage` now calls the messaging service (`src/lib/messaging/service.ts`) with the production gateway (`gateway.ts`). Purposes: CUSTOMER_REPLY, TRANSACTIONAL and INTERNAL. Reminders and cancellations use idempotency keys.
- Pure, tested rules: `policy.ts` (kill switches, risk states, opt-out, consent by mode, quiet hours, internal notices only to the team), `delivery.ts` (no resend of SENT or UNKNOWN, retry classes, circuit breaker, kill switch scope), `connection.ts` (connection events; a logout or forbidden is a possible restriction, never a confirmed ban). Tests: `tests/messaging-*.test.ts`.
- Routes: `GET/PATCH /api/apps/whatsapp/risk` (status and business pause), `POST /api/apps/whatsapp/risk/resume` (after a confirmation), `POST /api/internal/whatsapp/connection` (connection events). The Evolution webhook subscribes to `CONNECTION_UPDATE`.
- Status card in the WhatsApp settings tab (`WhatsAppRiskCard.tsx`). Business privacy text: a patient can stop messages by replying BAJA or STOP (ES and EN; needs a human legal review).
- Schema: `prisma/sql/31-whatsapp-outbox` and `prisma/sql/32-whatsapp-risk`, additive, verified up and down on the local demo database. **Not applied to production.**
- Bot replies: `POST /api/internal/whatsapp/send` (internal key, purpose fixed to CUSTOMER_REPLY, idempotent on the bot's own "bot-" key). The n8n workflow still calls Evolution directly until it is switched to this route (needs approval and an import).
- Held messages (quiet hours) are sent later by the reminder job (`drainHeld`), still under the policy and the breaker.
- Webhook secret: the first guard of both workflows drops events whose `jwt_key` header is not the secret of that environment.
- Consent: confirmations and releases pass the visit's consent into the policy.
- Platform line: the global kill switch stops the platform sender.
- Not done: the bot send node switch in n8n, the per-instance key migration for existing instances, and applying migrations 30 to 32 in production.

### Added (WhatsApp ban prevention: strict consent, opt-out, quiet hours, send pacing)
- Three pure, tested decision modules: `src/lib/wa-optout.ts` (detects "baja/stop/ya no me escribas" and never fires on "cancelar mi cita"), `src/lib/wa-pacing.ts` (quiet hours with midnight wrap, and a per-instance per-run send cap), `src/lib/wa-consent.ts` (strict consent with SHADOW/ENFORCE and a grandfather cutover). Tests: `tests/wa-optout.test.ts`, `wa-pacing.test.ts`, `wa-consent.test.ts`, plus new gate cases in `reminder-run.test.ts`.
- The reminder job (`src/lib/reminder-run.ts`, `reminder-data.ts`) applies the gates: a visit blocked by consent (ENFORCE only) sends no reminder and is never released (counts as confirmed); opt-out blocks in both modes; a night-time reminder is held for the morning when the visit allows it; at most 3 messages per WhatsApp number per 15-minute run, the rest deferred. The run response adds `blocked`, `shadowWouldBlock` and `deferred` counts. SHADOW (the default) measures what would be blocked without blocking anything.
- Inbound opt-out: `POST /api/internal/whatsapp/sync` detects a stop request, sets `whatsapp_chats.optedOutAt` and turns the bot off for that contact; a later message never re-enables it.
- Strict consent is captured at every booking entry point: the bot (`bot/book`, `WHATSAPP_BOOKING`, only when the sender books for themselves), the storefront `/agendar` (an optional unchecked "receive WhatsApp reminders" box, `WEB_CHECKBOX`), and the panel's "Nueva cita" (a staff checkbox, `PANEL_STAFF`). Stored on `appointments.whatsappConsentAt/Source` with `bookingChannel`.
- Settings (`/admin/whatsapp` reminders card, `PATCH /api/tenants/reminders`): quiet-hours window (default 21:00–08:00) and a "only message patients who agreed" toggle that flips the tenant SHADOW→ENFORCE and stamps `messagingEnforcedAt` so existing visits are grandfathered.
- Schema `prisma/sql/30-whatsapp-ban-prevention` (additive): `tenants.messagingPolicyMode/messagingEnforcedAt/quietHoursStartMin/quietHoursEndMin`, `appointments.whatsappConsentAt/whatsappConsentSource/bookingChannel`, `whatsapp_chats.optedOutAt/optedOutSource`. **NOT applied** — apply before the code (backup + approval).
- Never labeled "anti-ban" or "safe": these reduce preventable risk; they do not guarantee WhatsApp will not restrict a number. On a separate branch from the D1 security work, so it does not touch the D1 files.
## [Unreleased] — 2026-11-18

### Security (WhatsApp provider calls hardened — delivery D1 of the Evolution messaging plan)
- One module now talks to Evolution: `src/lib/messaging/evolution-adapter.ts`. It validates TLS on every call (the four `new https.Agent({ rejectUnauthorized: false })` bypasses in `whatsapp.ts`, `whatsapp-qr.ts`, `connect/whatsapp` and `whatsapp/status` are gone), sets a timeout on every request, and never returns or logs the provider response body (it can echo a phone number or the message text). Tests: `tests/evolution-adapter.test.ts`.
- Each WhatsApp instance uses its own token (Evolution 2.3.7 returns it as `hash` on create). `connect/whatsapp` no longer copies the global `EVOLUTION_API_KEY` into `connected_apps.accessToken`; it stores the instance token. The global key is used server-side only, for create and `fetchInstances`. `whatsapp.ts`, `platform-whatsapp.ts`, `whatsapp-qr.ts` and `whatsapp/status` send the instance token; `instanceKeyOf` falls back to the global key for rows that still hold it, and `whatsapp/status` upgrades such a row to the instance token when it reads it. Backfill for existing rows: `local-utils/whatsapp-instance-tokens.ts` (operator-only, dry run by default).
- Evolution signs every webhook call with a short-lived JWT (`EVOLUTION_WEBHOOK_SECRET` → `jwt_key` header, HS256, 10-minute expiry), so n8n can require JWT Auth on its trigger and reject forged `messages.upsert` posts. `connect/whatsapp` and the backfill set the header through `webhook/set`. New env vars: `EVOLUTION_WEBHOOK_SECRET`, `PLATFORM_WA_INSTANCE_TOKEN` (`.env.example`).
- Pending in D1 (needs human approval and an `~/.n8n-backups/` backup before any n8n write): import the JWT Auth check on the chat-workflow trigger, move the hardcoded Evolution and internal keys into n8n credentials, and rotate `EVOLUTION_API_KEY`, `INTERNAL_API_KEY` and `OPENROUTER_API_KEY` (all three are present in commit `dade484` in the public repo history; rotation, not history rewriting, is the fix).

## [Unreleased] — 2026-11-06

### Changed (Google connection asks for exactly the scopes the product uses)
- The Google Calendar connection asks for `calendar.events` (read, create, edit and delete events), `calendar.calendarlist.readonly` (list the owner's calendars, so busy times on every calendar count), `gmail.send` (the confirmation e-mail of `POST /api/internal/calendar/create-event`) and the account identity `userinfo.email` and `userinfo.profile` (`src/app/api/apps/oauth/google/start/route.ts`). `spreadsheets.readonly` is no longer requested: no code uses Sheets. Accounts connected before this change keep their old permissions and must connect again to read every calendar.
- `calendar.events` and `calendar.calendarlist.readonly` are sensitive scopes, and `gmail.send` is also sensitive (Google's Gmail API page lists it under sensitive scopes; the restricted ones are the read, compose and modify scopes). None of them needs the security assessment that restricted scopes need.
- Google's "app not verified" screen stays until Google approves these scopes (justifications, demonstration video, privacy policy with the limited-use statement, and the developer identity check in the Google Auth Platform console). Tests: `tests/google-oauth-scopes.test.ts`.

### Added (deterministic guard for requests for a person, WhatsApp agent)
- A guard in the n8n workflow (`Guard: Person Request`, local file, not in git) checks the customer's message before the agent runs. When the message explicitly asks for a person ("quiero hablar con alguien", "pásame con un asesor", "que me llamen"), it calls `POST /api/internal/bot/help` with `person_requested`, so the chat is marked, the bot steps aside and the team is told even if the model does not call `request_human_help`. It runs as a parallel branch of the credits guard, changes nothing the agent receives, and a failed call is ignored (`src/lib/person-request.ts`).
- Protected by `tests/person-request.test.ts`: the explicit requests are detected, booking for another person, prices, greetings, complaints and "persona" in other senses are not, the guard's expression is the module's pattern (run on the real node), the agent keeps the same inputs, the new nodes add no output, and the workflow has no cycle.

### Fixed (availability for the WhatsApp agent, ticket #112)
- Every requested hour gets one status: free, taken, closed (the business does not open then), past (the hour already passed) or no_fit (open, but the service does not finish before closing). Before, a closed hour, a past hour and an hour that did not fit were all reported as "no es hora de atencion", and an open hour off the service grid (09:15 for a 30 minute service) was reported as closed (`src/lib/slot-query.ts`, `src/lib/availability-message.ts`, `insideBusinessHours` in `src/lib/business-hours.ts`).
- Invalid input gets a clear error instead of a server error or a silent answer: a date that does not exist or is not a date (`date_invalid`, which used to return 500), an hour that is not a clock time (`time_invalid`; "9:00" is accepted as 09:00), `after` that is not an hour (`after_invalid`, which used to repeat the first hours), `time` and `edge` together (`time_and_edge`), and a service with no valid duration (`service_duration_invalid`).
- A past date, a closed day and a service longer than any block of the business each get their own sentence.
- The agent rules (local v3 workflow, not in git) say what to answer for each status and never offer hours when the tool fails.

### Added (owner notice when no assistant takes a chat that needs a person)
- When a chat that needs a person is sent to the owner because no assistant could take it (no assistant in the queue, or none reachable), the owner gets the same in-app notice as an assistant (`AssignmentToaster`), titled "Un chat necesita tu atención". It is shown once per notice and only to users with `users.manage`. The WhatsApp message to the owner is unchanged. `GET /api/apps/whatsapp/help-count` returns these notices as `assignments` with `kind: "unattended"`.

### Fixed (WhatsApp chat opened from a notice)
- The notice link (`/admin/whatsapp?chat=ID`) opens the chat also when the WhatsApp page is already open: the page follows the link (`useSearchParams`) instead of reading it once on load.

### Fixed (notice toast follows the design rules)
- The notice card has no shadow (`minimal-ui` audit).

### Added (assignment notices for chats that need a person)
- When the owner puts an assistant in charge of a chat (`Asignar a`), the assistant gets an in-app notice on any admin screen (`AssignmentToaster`): the customer's WhatsApp name (or the last four digits), the reason, and what to do. It is shown once per assignment and does not repeat after a reload. The sidebar counter next to WhatsApp shows, for an assistant, the open chats in charge of them; for the owner, the whole business.
- If nobody takes that chat 15 minutes after the assignment, the assistant gets a WhatsApp notice (plain text, never the customer's message). If the assistant cannot receive it, the owner is told instead.
- A chat in charge of an assistant without a WhatsApp number is no longer taken over in silence: the owner is told that the assistant cannot be reached and the assignee stays. The owner's assign menu marks such assistants "(sin WhatsApp)", and the page warns when one is assigned.
- Deactivating an assistant releases the chats they had in charge.
- Migration `prisma/sql/28-help-requests` gains `whatsapp_chats.helpAssignedAt` (still additive; applied to production on 2026-11-18 after a verified backup). `GET /api/apps/whatsapp/help-count` also returns `mine`, `mineHigh` and `assignments`.
- When a customer writes again while their chat still needs a person and nobody has taken it, the open chat says "Escribió de nuevo" in its banner, and the chat row shows a red message badge on the avatar (icon with a label for screen readers) (`helpCustomerWroteAt`, set by `whatsapp/sync`; cleared by marking the chat handled). The bot stays off; nothing is sent to the customer.
- The "Open chat" link of the notice (`/admin/whatsapp?chat=ID`) opens that chat. The chat list has an "A mi cargo" filter, and the rows of chats in the viewer's charge show a primary badge on the avatar ("A tu cargo"). The chat list does not show other assistants' names: the open chat shows who is in charge.
- The chat list shows every chat, ordered: help priority first, then the chats in charge of the viewer, then other assistants' chats, then unassigned ones, most recent first (`src/lib/chat-order.ts`).

### Changed (form controls and save buttons in settings)
- The escalation minutes ("Ayuda humana") are a number field like the reminder hours, not a dropdown. A numeric field keeps the text the person is typing: clearing it no longer saves 0 and typing no longer shows "01" (`src/components/ui/NumberField.tsx`, used by both cards).
- Save buttons of settings cards go on the right. The "Save specialized configuration" button of the WhatsApp settings is aligned the same way and no longer uses white text on the tenant's primary color.
- The rules are in `CLAUDE.md` ("Form controls", "Save buttons in settings cards").

### Added (WhatsApp chats that need a person, HITL)
- `/admin/whatsapp` marks the chats that need a person: a color bar, an icon and the reason as text (never color alone), the waiting time, and a "Necesitan ayuda" filter. High priority is red, medium is amber; those chats go first in the list. The open chat shows a band with the reason, who is in charge and the actions **Tomar**, **Marcar atendido** and (owner only) **Asignar a**. The sidebar shows a counter next to WhatsApp. Reasons live in one registry (`src/lib/help-reasons.ts`): wants to buy, asks for a person, a reply that was not delivered, the agent failed, no reply for 10 minutes, credits used up, online visit without a link; others exist but are off.
- Who is told: the assistant assigned to the chat; else a queue of active assistants with a WhatsApp number (fewest open chats, then the longest without a notice); else the owner. If nobody takes the chat within `Tenant.helpEscalationMinutes` (15 to 240, steps of 15, card "Ayuda humana" in Configuracion) the owner is told. The check runs inside `reminders/run` (every 15 minutes), so no n8n change is needed for the clock. Problems that hit the whole business (a failed send, credits, agent failure) notify once per hour, not once per chat. Answering from the panel or the phone marks the chat handled.
- Each staff member can have a WhatsApp number for these notices (`/admin/equipo`, `User.whatsappNumber`, action `set_whatsapp`; never the business line or the owner's number). The notice carries the reason and a link to the chat, never the customer's message. `bot/contact-status` never lets the bot answer the owner or the staff.
- New internal routes `POST /api/internal/bot/help` (any reason) and `POST /api/internal/bot/handoff` (purchase by default); `GET /api/apps/whatsapp/help-count`, `POST /api/apps/whatsapp/chats/[id]/help`, `GET/PATCH /api/tenants/help`. Migration `prisma/sql/28-help-requests` (additive; tested up, down and up again on the local throwaway database; **not applied to production yet**: apply before deploying this code).

### Added (WhatsApp bot availability and catalog)
- `bot/availability` accepts `time` (one exact hour: free, taken or outside hours, with the 3 nearest free hours) and `edge` (`first` or `last` free hour of the day), keeps `after` (exclusive) and returns the weekday of the date (`src/lib/slot-query.ts`). `bot/context` returns `kind` per catalog item: `CITA`, `INFORMACION` or `PRODUCTO` (`src/lib/product-kind.ts`).

### Fixed (WhatsApp bot QA)
- The bot-failure alert wrote its one-hour cooldown before sending the notice, so a failed notice silenced alerts for an hour. The cooldown (`src/lib/owner-alert.ts`) is now written only after the owner was told, and a failed notice answers 502 (`notifyTenantOwner` returns whether it sent).

### Added (ticket #103)
- The owner and staff create, edit, delete and restore visits from `/admin/citas`. "Nueva cita" books a free time for a patient on the phone or at the counter (a known number prefills name, age and email), also for another person ("Recomendado por" the requester), and can mark the visit already confirmed so the reminder does not ask SI. "Editar" changes service, time and patient details; the phone never changes. Staff only books free times inside business hours, even through the API; the owner may save on top of a visit or outside hours after a warning (permission `appointments.overbook`). New routes `POST /api/appointments/[id]/restore`, `GET /api/appointments/services`, `GET /api/appointments/known-patient`.
- Soft delete for visits: deleting hides the visit everywhere and frees its slot, but keeps the row (`deletedAt`, `deletedById`) and a delete / restore history (`appointment_trail`), shown in the new "Eliminadas" tab. A visit can be restored only before its start time and never on top of another visit. Migration `prisma/sql/27-appointment-soft-delete` (additive; tested on the local mirror, **not applied to production yet**: apply before deploying this code). A guard test fails on any new appointment query that forgets the `deletedAt` filter.
- Every "time already taken" answer (panel, restore and the WhatsApp bot's `book` and `reschedule`) now brings the 3 nearest free times, so the bot offers other times in the same reply instead of a bare "not available".
- The screen warns when a visit was saved but the connected calendar could not be updated.

### Changed (ticket #103)
- "Reabrir" a cancelled, no-show or attended visit into the future now checks its slot for every role and brings its calendar event back; a past cancelled visit cannot be reopened. Before, it reopened without any check and could stack two visits on one time.
- Visits booked from the panel always belong to the phone's guest account; a typed email no longer links the visit to an existing account.
- On a phone, the mini calendar in Citas scrolls with the page instead of covering the visits.

### Fixed
- The "Confirmar" button in Citas sent a fixed Spanish text with emojis and a time 6 hours off (server time); it now sends the same text as the Confirmations tab, in the business language and Mexico time.
- The confirm-appointment notice no longer names the WhatsApp provider or shows its raw response: the send helper returns neutral reasons (`src/lib/whatsapp-reasons.ts`), the route runs them through `safeFailureReason`, and the detail stays in the server log.
- The Spanish sidebar shows "Panel" and "Reseñas" instead of "Dashboard" and "Reviews".
- The privacy notice and terms pages (`/privacy`, `/privacidad`, `/terms`, `/terminos`) showed two navbars (and two footers) on a business subdomain: they lived inside the storefront route group, whose layout adds the store navbar, footer and WhatsApp button on top of the legal page's own header. They now live in their own `(legal)` route group (same URLs). The privacy link the WhatsApp bot sends opens the page with a single header.

### Added
- Short links on the business subdomain: `<tenant>.newaigent.com/ubicacion` (directions in Google Maps, built from the business address) and `<tenant>.newaigent.com/online/<code>` (the video call of one appointment, open from its start until one hour after it ends). The bot, the reminders and the confirmations send these instead of the long URLs. Migration `prisma/sql/26-meet-short-code` (one nullable column and one unique index), applied to production on 2026-11-13 after a verified `pg_dump` backup. Routes `src/app/ubicacion/route.ts` and `src/app/online/[code]/route.ts`; helpers `src/lib/short-links.ts`; tests `tests/short-links.test.ts`.
- Reminder, confirmation and cancellation texts can use `[Nombre del médico]` (`[Owner name]`): it fills with the business owner's name (`Tenant.ownerName`). Without a name the tag goes, together with the article before it, so no sentence ends in "con el." (`renderTemplate`, `responsable` value; tests `tests/reminder-owner-tag.test.ts`).
- Saving a text that uses an empty field is refused with an error that names the field to fill: `[Nombre del médico]` without an owner name, or `[Ubicación]` without a business address (`unfilledFields` in `reminder-template-rules.ts`, checked in the card and in `PATCH /api/tenants/reminders`; codes `template_needs_owner_name` and `template_needs_location`; tests `tests/reminder-unfilled-fields.test.ts`).
- The owner or person in charge is required on the business page and in `PATCH /api/tenants/business` (`owner_name_required`; tests `tests/owner-name-required.test.ts`).

- Team screen `/admin/equipo` (ticket #22): the owner creates staff users with a temporary password shown once, resets passwords, and deactivates or activates accounts. APIs `GET/POST /api/admin/users` and `PATCH /api/admin/users/[id]`, permission `users.manage` (owner only). User limit by plan: Start 1, Plus 2, Pro 3, owner included (`src/lib/user-limits.ts`); the count and the write share one transaction, so two requests at once cannot pass it. An email already used in the business is refused, never converted.
- First sign-in with a temporary password: the user lands on `/cambiar-contrasena` and can open nothing else until they choose a password (`POST /api/auth/password-change`; the rule is shared with the owner's password card).
- Live account check: the account row (`role`, `isActive`, `mustChangePassword`) is read on every authenticated request, so a deactivated, deleted or demoted user loses access on the next request instead of when the 30-day token expires. `SessionWatch` sends a locked user out of the CRM on the next section change. An owner reset, a deactivation and a `/recuperar` reset raise the account's `sessionVersion`, which ends every earlier session for good, so a stolen cookie does not come back when the user chooses a new password. New columns in `prisma/sql/23-user-access` (tested on the local mirror, **not applied to production yet**: apply before deploying this code).
- Sign-in answers in the same time for an unknown email, a deactivated account and a wrong password (`src/lib/sign-in-check.ts`). Google sign-in is refused when the account it signs in as is staff or deactivated.
- Visit modality per service: each bookable service can be in person only, online only or both (`Product.visitModes`, migration `prisma/sql/24-product-visit-modes`, applied 2026-11-10). The business setting "How you see patients" is now the default and a service overrides it. With one mode the customer is not asked but is told; the bot booking and the web booking refuse a mode the service does not offer (`modality_not_available`). Fixes the bot offering an online visit for an in-person-only service
- Price that depends on the assessment (`Product.priceMode` FIXED, FROM or ON_REQUEST, `Product.assessmentProductId`, migration `prisma/sql/25-product-price-mode`, applied 2026-11-10): a service can show "From $X" or "Price after assessment" instead of an exact price, and an on-request service can point to the service to book to learn it (the injury that points to the general consultation). Checkout and orders refuse any item that is not a fixed price, the bot gets no number for an on-request service, catalog price sorting puts on-request items last, and a free service (price 0) is allowed. See `.claude/plans/price-by-diagnosis.plan.md`.
- The WhatsApp reminder says where to go: an in-person visit gets `Ubicación: <address> (<Google Maps directions link>)` and an online visit gets its Meet link (`Videollamada: <link>`), right after the visit details and before the request to reply SI, which stays last (`withLocation`, `placeText`, `locationText` loaded in `reminder-data.ts` with `locationTextForBot`). Visits from before `modality` count as in person; a business without a physical location, or an online visit without a Meet link, gets no line. Tests: `tests/location-line-text.test.ts`.
- New `[Ubicación]` / `[Location]` tag for the reminder and confirmation texts: the address with directions link for an in-person visit, the Meet link for an online one. A text that uses it is not given the automatic line a second time. With nothing to show the tag renders empty and the gap is closed. The cancellation text rejects it (`template_location_not_allowed`, in the card, in `PATCH /api/tenants/reminders` and at send time through the default-text fallback). The card offers a "Location" button only in the reminder and confirmation fields. Tests: `tests/location-tag.test.ts`.
- A visit booked for someone else tells its patient who booked it: the reminder and the owner confirmation add a line with the booker's first name (or "another person") and ask the patient to reply to the message if they did not request it (`withBookedBy`, `bookedByLine` and `bookedByAnon` in the customer texts). `bot/book` also accepts `senderName` (the WhatsApp profile name, sent by the workflow) as the booker's name when the number has no earlier visit (`cleanSenderName`).
- Recommended by: a visit booked for someone else is an automatic recommendation. The appointment saves who booked it (`referredByKey`, `referredByName`, migration `prisma/sql/22-referred-by`, applied 2026-11-06 after a verified backup). `/admin/citas` and the patient history show "Recomendado por …". The booker also sees these visits in the bot's `my-appointments` and can cancel or reschedule them (`visitsOfSender`).
- WhatsApp bot: a registered patient sees their stored name, age and email and confirms them once before booking; a visit for another person asks that person's name, age, WhatsApp number and optional email and is saved under their own number (`patientPhone`, `resolveBookingPhone`), so the history and reminders go to them. `bot/context` now returns `patient.email`. Needs the chat workflow re-imported after this code is deployed.
- `/admin/citas` opens on today's appointments (clinic calendar day, not the browser's) with two labeled filter rows, Date (Today, a picked day, All dates) and Status. The KPI cards and the status counts follow the chosen day instead of always counting the whole month.
- Tenant-aware text color on primary fills: `--on-primary` in the theme variables (`readableTextOn`, tests in `tests/theme-vars.test.ts`); the date chips, status tabs, calendar day, Save and visit buttons use it instead of `text-white`. `BookingFlow` now uses it too. New shared `FilterChip` and `RadioOption` components (44px tap targets on phones) and the `scrollbar-slim` style (tenant-colored, used by chip rows in citas, the day picker and the chat suggestions).
- Patient intake on the first booking: full name, age and an optional email, for the WhatsApp bot (`bot/context` returns `patient`, `intake`, `modalityMode`; `bot/book` with `intake: "v2"` enforces it) and for `/agendar`. A number that already has an appointment is never asked again. New pure rules in `src/lib/patient-intake.ts` with tests.
- Visit modality (in person or online): `Tenant.serviceModes` setting in `/admin/negocio`, `Appointment.modality`, `customerAge` and `meetUrl`. Shown in `/admin/citas` (badge, age, video link), the calendar events and the patient history. Google events get a Meet link only for online visits and the business address as location for in person ones. Migration `prisma/sql/21-patient-intake` applied to the real database 2026-11-06 after a verified backup (code not deployed yet).
- The Google Meet link of an online visit is added to the WhatsApp reminder, the confirmation reply after SI, and the owner's confirmation messages (Confirmaciones tab and the Confirmar button), so a patient without email still receives it (`withMeetingLink`, tests in `tests/meeting-link-text.test.ts`).
- Email is optional: no email means no calendar invitation; the visit is still saved and mirrored on the doctor's calendar. Patients without email use a placeholder login `<patientKey>@wa.guest.local`.
- The bot offers at most 3 free hours per reply (`after` returns the next ones) and every greeting introduces the bot.
- Owner password change on `/admin/negocio` (security section, saved with the page's Save button). Rules shared with register and onboarding: minimum 10 characters, maximum 72, common passwords refused, must differ from the current one (`src/lib/password-rules.ts`).
- Owner password reset with a one-time code by WhatsApp: `/recuperar`, one page in two steps (email, then the six-digit code and the new password), linked from the login page. Codes are stored as HMAC hashes, expire after 5 minutes, are single use, and are refused after 5 wrong tries. The reply is the same whether or not the email exists. Sent from the NewAigent line (`PLATFORM_WA_INSTANCE`), not from a tenant's bot. Migration `prisma/sql/20-password-reset-code` applied to production 2026-11-05 (local time) after a verified backup.
- Owner number rule: the business's WhatsApp number cannot be the line the bot sends from (`owner_number_is_bot_line`, `src/lib/whatsapp-number.ts`).
- Color check for tenant screens: `local-utils/minimal-ui/theme-colors.js` (FAIL for palette colors and hex values, WARN for red status colors). Documented in CLAUDE.md, to run before and after any UI change.

### Changed
- `/recuperar` ignores deactivated accounts, and a successful reset settles a pending temporary password. A pending reset code is cleared when the password changes another way (ticket #22).
- `PATCH /api/orders/[id]` answers 401 instead of failing when the session has no user (ticket #22).

### Not yet done
- Reminder address and `[Ubicación]` tag: browser check of the settings card, a real send with test visits (in person, online with a Meet link, with the tag) and `npm run build`. The reply after SI and the Confirmar button in Citas do not include the address.
- Patient intake, modality and Meet links: deploy the code, re-import `n8n-chat-workflow-v2.json`, then test with a real number (new patient, known patient, no email, online and in person). Not tested end to end yet. Postponed: a business-entered meeting link, Teams links for Outlook, modality tag in the reminder templates, `cancel` and `reschedule` still match by raw phone (ticket #17).
- The owner number is not yet checked against the bot line on WhatsApp connection (`/api/apps/whatsapp/status`); the decision on logging the line out is pending.
- Other devices stay signed in after a password change or reset (`passwordChangedAt` check pending).
- Reset codes not yet tested end to end; no real message sent.

## [Unreleased] — 2026-10-26

### Changed
- Landing page prices for Mexico (Spanish): three cards Start $499, Plus $899 and Pro $1,499 MXN per month, with 250, 600 and 1,200 conversations, the features and the one-time setup fee ($2,500, $5,500, $9,500, net). Monthly only (the annual switch is hidden in Spanish). Plus is the recommended plan. English keeps the original three cards until the United States plans are defined. Prices still come from Stripe (`/api/billing/prices`: Start from `STRIPE_PRICE_STARTER_MONTHLY`, Plus from the new `STRIPE_PRICE_PLUS_MONTHLY`, Pro from `STRIPE_PRICE_PRO_MONTHLY`), with $499, $899 and $1,499 as fallback when a price is missing. The checkout still has two plans (Start uses STARTER; Plus and Pro use PRO). New docs `analisis-costos-y-precios-eeuu.md` (USD, Stripe estimates) and implementation fees in `analisis-costos-y-precios.md`.
- Privacy notice and terms of service rewritten (es and en, platform and each business). They now describe what the product really does: the data handled (health, pets, conversations, calendars), the providers and transfers (OpenRouter and model providers, AWS, Google Maps, Google Calendar and Outlook, OpenAI), automatic cancellation of unconfirmed appointments, the AI assistant, retention and rights, and who is responsible (the business) and who processes (NewAigent). Absolute promises were removed (never trains, 100 % availability, 99.9 % SLA, impossible cross access, end-to-end encryption). Plans and prices are no longer hardcoded. The business version uses the business public data. Operator data lives in `src/lib/legal-entity.ts` (empty: fill and have a lawyer review before publishing).
- Customer data goes to paid models: the WhatsApp bot uses `google/gemini-2.5-flash` with `openai/gpt-4o-mini` as fallback (no `:free` models left in the chat workflow). OpenRouter requests send `provider: { data_collection: "deny" }`; `OPENROUTER_REQUIRE_ZDR=true` adds zero data retention. A 404 from OpenRouter moves to the next model.
- Real model cost: `computeProviderCost` has a price table per model (Gemini Flash, DeepSeek, GPT-4o mini, GPT-4o). Before, any paid model other than GPT-4o was recorded at the retail rate, which would have overstated cost about 10 times for Gemini Flash.
- Booking form asks for acceptance of the privacy notice (link to `/privacidad`) and, at health businesses, explicit consent to the health details written. The bot introduction adds the business privacy link.
- Booking page (`/agendar/[slug]`): times that are past or taken stay in the list as grey, disabled buttons instead of disappearing. `GET /api/appointments/availability` returns `allSlots` next to `availableSlots`; the bot and Newy AI still receive only free times.
- Reminder timing in half hours: the reminder can go out and the visit can be released at any multiple of 30 minutes. Stored in minutes (`tenants.reminderLeadMinutes`, `tenants.confirmationDeadlineMinutes`); the hour columns are legacy. The settings card shows hours (1,5 = 1 h 30 min) and blocks any window that is not valid, with the reason. The settings API checks the same bounds.
- WhatsApp bot greeting: a plain greeting gets a fixed reply from the server (no model call, no AI credits). The bot introduces itself ("soy el asistente de WhatsApp de [negocio]") when nobody wrote to the contact in the last 12 hours, not only on the first message. The chat workflow sends the reply and stores it as a bot message; the agent receives the introduction flag from the server. Re-import the chat workflow in n8n to apply.
- WhatsApp bot: a booked or rescheduled appointment includes the office address and map link when the owner set a physical location. `bot/book` and `bot/reschedule` return `location` (null without a physical location); the chat workflow prompt adds the "Ubicación" line. Re-import the chat workflow in n8n to apply.
- WhatsApp bot introduces itself in its first reply of a conversation ("Hola, soy el asistente de WhatsApp de [negocio]."). Prompt rule in the chat workflow; the reply cleaner keeps the introduction. Re-import the chat workflow in n8n to apply.
- Cancellation notice for lack of confirmation: the default text (es and en) now names the service, date and time, says the slot is free, and invites the customer to book again. Owners with their own text keep it.
- Reminders are timed from each visit, not from a clock time. `reminderLeadHours` (2 to 72) sets when the reminder goes out, and `confirmationDeadlineHours` (1 to 48) sets when an unanswered visit is released. The window between them must be at least 30 minutes; shorter windows count the visit as confirmed. The reminder goes out at the exact moment, also at night. The day-before mode and the fixed send time are removed from the screen (the columns stay as legacy).
- Database: column `tenants.reminderLeadHours` added (default 24, so existing tenants keep a day-before reminder with their deadline).
- API: `PATCH /api/tenants/reminders` rejects a deadline that is not earlier than the lead time (`reminder_window_invalid`).

### Fixed
- The storefront homepage did not show the business hours saved in `/admin/negocio`. The about card now has an "Opening hours" row (Monday first, closed days marked, several blocks per day listed), with texts in Spanish and English (`locationUi.hoursLabel`).
- Released visits stayed in Google or Outlook: when the calendar token was missing (expired and not refreshed), the link was cleared as if the event had been removed. The link is now kept, and the reminders job retries the removal of cancelled visits (up to 20 per run) and clears the link only after the event is gone.
- Reminders: a visit booked after its reminder time no longer gets silence. If its release deadline is still ahead, the confirmation request goes out on the next run (about 15 minutes), and the visit is released if nobody answers SI by the deadline. Before, these visits were treated as confirmed and got no message at all.
- Newy AI appointment data (`get_appointments`): it no longer sends the patient email, visit notes or clinical notes to the model. Times are clinic time (America/Mexico_City) instead of UTC, and "today", "tomorrow" and a chosen date use clinic days instead of the server clock.

### Added
- Newy AI helper tools: `get_business_profile` (name, description, owner, address, schedule), `search_products` (public catalog fields), `get_schedule_availability` (free times for a day, same rule as booking), `get_confirmation_status` (counts only), `get_whatsapp_summary` (counts only). Product, FAQ and business tools are open to every vertical; schedule and confirmation tools follow booking.
- Check: `local-utils/check-newy-tools.ts` (read-only, live database) and new cases in `local-utils/check-vertical-profile.ts`. Helpers `clinicDateKeyOf` and `addClinicDays` in `src/lib/clinic-time.ts`.
- Documentation: spec 21.12 describes the Newy AI tools and their data limits.
### Fixed
- Newy AI could not read the business FAQs. New helper tool `get_faqs` returns the active questions and answers of the tenant (`prisma.fAQ`, always filtered by `tenantId`). It is available to every vertical. The system prompt now tells Newy to use it for FAQ questions and not to invent answers when the FAQ does not cover them.

### Added
- Pets for veterinary and pet-care businesses: `Pet` model and `Appointment.petId`. Web booking and the WhatsApp bot ask for the pet's name and species (`pet_required` without a name). The history groups by owner, shows each owner's pets, filters visits by pet, and shows the pet on every visit. The appointments screen shows the pet under the owner. The calendar title includes the pet.
- Checks: `local-utils/check-vertical-profile.ts`, `local-utils/check-pets.ts`, `local-utils/check-pets-columns.ts`, `local-utils/check-location.ts`, `local-utils/check-tenant-location-columns.ts`.
- Documentation: location database change, public Places rate limit, credits badge, and bot appointment rules are now in spec section 21 and the bot doc.- Checks: `local-utils/check-vertical-profile.ts`, `local-utils/check-pets.ts`, `local-utils/check-pets-columns.ts`.
- Database: table `pets` and column `appointments.petId` added with `prisma db execute`.

### Changed
- minimal-ui pass on recently changed screens: the credits badge card no longer tints its background on hover (border only). Codemod found no other changes; the remaining `shadow-lg` matches are overlays.
- Admin sidebar header shows the business name instead of the hardcoded "CRM Nutrición" (desktop and mobile). The name comes from the tenant; when it is empty the store fallback text is shown.

### Added
- Product form: the existing categories or specialties of the business appear as buttons under the field; clicking one fills it. Before, they only appeared as browser suggestions, which hid them once the typed text matched none.

### Added
- WhatsApp pairing QR refreshes automatically while the owner waits (about every 25 seconds, like WhatsApp Web). After about 3 minutes it shows "El código QR expiró" with a button to generate a new code. Helpers in `src/lib/whatsapp-qr.ts`; timing stored in `ConnectedApp.metadata`, no schema change.

### Changed
- Default confirmation text (reminders, es and en) is now an explicit question: "¿Confirmas tu cita? Responde SI para confirmarla…" / "Do you confirm your appointment? Reply SI…". Tenants with a saved custom text keep it.
- Sign-up logo goes straight into the tenant's folder (`newaigent/<tenantId>/logo`). The sign-up form sends the file with the registration request (multipart), and `POST /api/tenants/register` uploads it after the business exists. The public upload route (`/api/upload/public`) and its staging folder are removed.
- Storefront product cards (`ProductCard`, shared with the catalog): names wrap instead of clipping (the price no longer squeezes them), the time badge is neutral, the card has a plain border and no shadow, and the image corners use `rounded-xl`.
- Storefront home "Servicios y consultas" and "Preguntas Frecuentes": smaller headings and tighter spacing, the "Ver servicios" button uses the shared secondary style (readable on pale tenant colors), the "Ayuda" pill is neutral, FAQ questions are medium weight with a plain chevron, and answers keep the owner's line breaks.
- Storefront "Sobre Nosotros": left-aligned text column, the business description keeps its line breaks (`whitespace-pre-line`), owner and address are label/value rows with thin dividers, and the directions link is readable (neutral text with a tenant-colored underline). minimal-ui style.
- Banner renderer: `tenantId` is required (`400 tenantId is required`) and the temporary overlay goes into `<root>/<tenantId>/temp`. Before, a missing tenant wrote to a shared `campaigns` folder and the overlay sat in a shared temp folder.
- Cloudinary root folder renamed from `nutriologas` to `newaigent` (Cloudinary folder renamed with the Admin API, `local-utils/rename-cloudinary-root.ts`). The root is one constant in `src/lib/cloudinary-root.ts` and is used by the tenant uploads, sign-up uploads, banner renderer and the logo move. Existing image URLs in the database are no longer valid; the database is being recreated, so the affected business accounts are deleted and created again.
- Sign-up logo: the logo uploaded during sign-up is moved from `nutriologas/signups` into the tenant's folder (`nutriologas/<tenantId>/logo`) once the tenant exists (`moveLogoToTenant` in `src/lib/cloudinary.ts`, called by `POST /api/tenants/register`). If the move fails, sign-up still succeeds and keeps the sign-up copy. Logos from earlier sign-ups are not moved.

### Fixed
- Negocio: a logo URL that fails to load shows the empty-logo placeholder instead of broken alt text.
- Product form: the categories request is no longer cached (`force-dynamic` on `/api/products/categories` and a timestamp on the fetch), so a saved category such as "Cirugia" shows in the chips.
- Product form: the category list reloads after each product save, so a new category appears in the list straight away (before, only a page reload showed it).
- Sign-up country and phone-code selectors: the country code (for example "MX") is a small label instead of large text.
- Sign-up modal: clicking outside no longer closes it and loses the typed data. It closes with its X button; a click outside only closes open dropdowns.
- Sign-up address: when Places search is unavailable, the typed address now reaches the form (it used to show "Elige la dirección de tu negocio" after typing), and the input stays visible while typing.
- Address field (sign-up and Negocio): the input is always editable. A picked place shows below it with a clear button, and typing over a pick clears it and searches again. Before, a picked or typed value could replace the input, so typing stopped. The typed text is now the address on every keystroke (at least 5 characters), so a failed or late search can no longer drop it and Continue accepts it; only a Places pick adds coordinates.

## [Unreleased] — 2026-10-23

### Changed
- Vertical behavior now comes from one profile (`src/lib/vertical-profile.ts`). Sidebar, storefront, Newy AI and the history screens follow it for every vertical: orders, service-first catalog, and the customer group name (patients, pets, travelers, customers). Stores without booking no longer see history.
- Newy AI gets only the tools for its business: sales tools only for stores, appointment tools only with booking on. `POST /api/chat` refuses other tool calls. Per-vertical directives cover SERVICES, PET_CARE, TRAVEL and GENERAL.
- The triage page (`/admin/pacientes`) has a sidebar link when `isTriageEnabled` is on.

### Added
- Owner name and business location on the tenant: `ownerName`, `hasPhysicalLocation`, `address`, `placeId`, `latitude`, `longitude`. Captured at sign-up and in `/admin/negocio` (address picked with Google Maps search, typed fallback when search is unavailable), shown on the storefront home with a "Cómo llegar" link, and sent to the WhatsApp bot (`ownerName`, `locationText`). New public endpoints `/api/places/search` and `/api/places/details`, env var `GOOGLE_MAPS_API_KEY`.

### Changed
- Minimal UI pass on tenant screens: the calendar's dark mode colors and column headers follow the spec; the dashboard rating icon circle is neutral.
- Sidebar credits badge shows the used share as a percentage (for example "7% Usado") instead of the dollar amount; the limit stays in dollars.
- Sidebar credits badge no longer shows the dollar limit; it shows only the used percentage.
- WhatsApp bot (`local-utils/n8n-chat-workflow-v2.json`): cancel and reschedule always call `list_my_appointments` in the current turn instead of reusing an earlier list, so visits that already passed are no longer offered; the bot describes visits by service, day and time, never by ID.
- WhatsApp bot: rescheduling no longer asks for name or email. `book_appointment` is described as new bookings only, `reschedule_appointment` as the way to move a visit, and the prompt forbids using the booking tool to move one.

## [Unreleased] — 2026-10-21

### Added
- **Appointment reminders with confirmation**: one reminder per visit, the day before or the same day at a set clinic time. It asks the customer to reply SI. If there is no reply by the deadline (hours before the visit), the visit is cancelled, the calendar event is removed and the slot is freed. Replaces the old 24 h / 2 h reminders. Business settings in the "Recordatorios y confirmación" card on `/admin/negocio`.
- **Confirmation from the chat**: a clear "sí" confirms the waiting visit before the AI agent runs (`POST /api/internal/bot/confirm`). The agent has a `confirm_appointment` backup tool.
- **Confirmations tab** on `/admin/whatsapp`: visits waiting for the reply, with "Confirmar" and "Liberar ahora".
- **Reminder cost**: each reminder sent is charged at `REMINDER_COST_USD` ($0.0085 by default, Meta's Mexico utility rate from secondary sources) and counted in `AiTokenLedger.reminderCount`. The platform's own cost is `REMINDER_PROVIDER_COST_USD`.
- **Message language per business** (`messageLanguage`, es or en): all customer reminder messages, dates and times follow it. Default texts live in the translation files.
- **Owner text with plain labels**: owners insert details with buttons (Servicio, Fecha, Hora, Hora límite, Nombre del negocio, or the English labels). The server accepts the labels of every language.
- **Bot invites need an email**: the bot must collect a valid customer email before booking. `POST /api/internal/bot/book` returns `email_required` without one, so every bot appointment carries an attendee and the Google or Outlook invite goes out. The `book_appointment` tool marks the email as required.
- **Service delete is hard when unused**: `DELETE /api/products/[id]` removes the row only when no order item, review or appointment uses it. Otherwise it stays a soft delete.
- **Category autocomplete**: `GET /api/products/categories` (admin) lists the tenant's distinct categories; the product form suggests them through a native datalist.
- **No past appointments**: `POST /api/appointments` rejects a time that has already passed (`date_in_past`) for every creator, admins included. The web availability hides slots that have started today. The bot prompt tells the model not to offer past hours; the bot's availability and booking routes already enforced this.
- **Bot calendar**: `bot/context` returns `calendarText`, the next 14 clinic days with weekday, date and hours (`upcomingCalendarText` in `src/lib/business-hours.ts`). The bot prompt uses it for weekdays and dates. Previously the model computed weekdays itself and quoted wrong days (e.g. Friday 24 for Friday 23, and a closed Tuesday that was open).
- **Owner alerts (WhatsApp)**: `notifyTenantOwner()` (`src/lib/whatsapp.ts`) sends a best-effort WhatsApp message to the tenant's own connected number (`Tenant.whatsappNumber`) — the only notification channel in the app. Two triggers: (1) monthly AI credits crossing from available to exhausted, fired once per billing period from `recordTokenUsage` (`src/lib/credits.ts`); (2) the WhatsApp bot's entire model cascade failing for a customer message, via the new `POST /api/internal/bot/alert-failure`, throttled to once per 60 minutes per tenant (`Tenant.botFailureAlertedAt`).
- **WhatsApp bot credit gate**: `POST /api/internal/bot/context` now returns `creditExhausted` (from `getCreditStatus()`). The n8n workflow's new "Guard: Credits OK" node skips the LLM call entirely once a tenant's monthly credits are exhausted and sends a fixed degrade reply instead — previously the bot kept answering (and spending real money) with no cap.
- **WhatsApp bot failure handling**: the "Bot Agent" node now has `onError: continueErrorOutput`. If the entire OpenRouter model cascade fails, the customer gets a fixed apology reply (logged in the chat history) instead of total silence, and the owner is alerted. Closes the documented gap in `local-utils/N8N_WHATSAPP_BOT_DOCUMENTATION.md`.
- **Shared OpenRouter balance visibility**: `local-utils/check_shared_balance.js` sums `AiTokenLedger.realProviderCostUsd` across all tenants (current period and lifetime) — operator-only, never shown to tenants, since all tenants share one OpenRouter account with no per-tenant key.
- **Social campaign failure alerts**: `POST /api/internal/campaigns/alert-failure` notifies the tenant owner over WhatsApp when a scheduled post fails, throttled to once per 60 minutes using the campaign's existing `lastErrorAt`. The social campaign workflow's "Notify Error" node posted to `$env.WEBHOOK_URL`, which this n8n instance doesn't expose, so it silently never alerted anyone; it now calls this endpoint instead.

### Changed
- **Reminder settings moved to WhatsApp**: both reminder cards ("Recordatorios y confirmación" for timing, "Mensajes al cliente" for language and texts) are on the WhatsApp Settings tab, not on `/admin/negocio`. Each card saves only its own fields.
- **Bot tools return errors as data**: the five bot tool nodes set `neverError`, so a 409 such as `slot_unavailable` reaches the agent as a message and the customer gets a normal reply instead of a failed run.
- **Reschedule and cancel without name**: the bot no longer asks for the customer's name or email when rescheduling or cancelling. Those requests use the WhatsApp number and `list_my_appointments`.
- **Availability hides past slots today**: the web availability endpoint drops slots whose start has already passed.
- **OpenRouter cascade order**: `OPENROUTER_MODELS` now tries the free models first (`nemotron`, `gemma`, `openrouter/free`), with Claude Sonnet 4.5 and GPT-4o as a last-resort paid fallback — reversed from the previous paid-first order. A $10 top-up to the shared OpenRouter account permanently raises its free-model daily cap (50 → 1000 requests/day); trying free models first spends that unlocked capacity before touching real dollars, and avoids Claude's zero-margin cost (its real cost equals the tenant's retail rate).

## [Unreleased] — 2026-10-20

### Changed
- **Business hours (one schedule)**: `Tenant.businessHours` is the only source of booking hours. It is a weekly schedule edited in `/admin/negocio` (`src/lib/business-hours.ts`). The web availability and web booking, and the bot (`bot/availability`, `bot/book`, `bot/reschedule`), read it. The hard-coded hours are gone: the web used Mon-Sat 09:00-18:00 and the bot used 08:00-20:00 every day, so a service could show slots on the web and none in the bot. The default is Mon-Sat 09:00-18:00, Sunday closed. Public web bookings outside the hours return `outside_business_hours`. Admin-created appointments are not restricted. A day can have several blocks (up to 4), so a lunch break is a gap between two blocks; a session never spans a gap. The product form warns when a service is longer than the longest block of the week.
- **Minimal UI for tenant screens**: CRM, storefront and login/registro follow a flat, neutral style (spec in `.claude/skills/minimal-ui/references/style-spec.md`). Shared classes `card`, `btn-primary`, `btn-secondary`, `btn-ghost`, `input` and `badge` no longer use gradients, blur, heavy shadows, hover scale or uppercase labels. Tenant colors and font are unchanged.
- **Tools**: `local-utils/minimal-ui/audit.js` (read-only report) and `restyle.js` (dry run by default, `--write` to apply).
- **Agent prompts**: Designer, Dev, Code Reviewer, Tester and Orchestrator prompts now include the minimal UI rules.
- **API error codes**: customer-facing routes return `{ error: <code> }` instead of raw text. Codes are typed in `src/lib/api-errors.ts` (`apiError`) and translated in the UI with `translateApiError` (`src/i18n/validation.ts`) from `t.apiErrors`. Migrated: `appointments`, `appointments/[id]`, `appointments/availability`, `checkout`, `reviews`, `reviews/[id]`, `auth/register`, `tenants/register`, `tenants/check-slug`, `tenants/business`, `upload/public`, `chat`. Call sites: BookingFlow, ReviewForm, checkout page, registro, OnboardingModal, ChatAssistant, admin citas, admin negocio. Unknown codes show the raw text, so routes not migrated keep working.
- **Resource forms as modals**: FAQ, carrusel, productos/servicios and the social campaign form ("Nueva campaña" / edit) use the shared `FormPanel` modal (`src/components/admin/FormPanel.tsx`). The campaign list stays visible behind the modal. Productos fields follow the tenant's `vertical` and `isBookingEnabled` (`src/lib/product-form-profiles.ts`, provided through `TenantMetaProvider`).
- **Citas paginated by month** (`GET /api/appointments`, admin): the agenda loads one month (`month=YYYY-MM`) with optional `day`, `status`, `q`, `page` and `pageSize` (default 20). Counts and days-with-appointments cover the whole month. The old `limit=200` returned the oldest 200 native appointments and silently dropped newer ones. Non-admin responses are unchanged.
- **Minimal UI audit rules**: `local-utils/minimal-ui/config.js` now catches arbitrary values (`blur-[..]`, `shadow-[..]` with an optional `/NN` opacity, `rounded-[Nrem]`). The first run missed 11 of them in tenant screens. Removed with the codemod (8 shadows, 1 tinted border). The storefront "Sobre Nosotros" section lost its blurred blobs, backdrop blur and oversized radius and now uses `.card`.
- **Google sign-in hidden** on `/login` (`GOOGLE_LOGIN_ENABLED = false`). The NextAuth provider stays configured.
- **Citas card layout** (`admin/citas`): date and time on the left, service, patient and notes in the middle (notes have a label above the text), status and actions on the right. Motivo and clinical notes show the text as the bot or the patient wrote it, keeping its line breaks (`whitespace-pre-line`). No parsing of field labels, because the format depends on what the bot sends. The patient line is hidden when it repeats the service or event title (common with Google Calendar events). Uses `rounded-xl`, gray borders and `text-xs` labels.
- **Confirmations**: `ConfirmModal` replaces the inline confirm in `admin/apps` and uses the tenant primary color for the confirm action.
- **Tenant styling of remaining screens**: `TrialBanner`, `CreditsDrawer`, `admin/citas` KPI cards and action buttons, storefront footer, booking CTA, `admin/apps` integration cards, social campaign toast and setup page, `CampaignMetrics` and `CalendarView` use tenant tokens (`primary`, `secondary`, `accent`) and neutral surfaces instead of hardcoded colors or gradients.
- **Phone numbers with country code**: the booking form (`src/components/shop/BookingFlow.tsx`) and `/admin/negocio` have a country code selector. The number is stored as `+<dial><digits>` (default `+52`) via `buildFullPhone` and `splitFullPhone` in `src/lib/phone.ts`. A number typed with a leading `+` overrides the selector.

### Added
- **Patient history**: `/admin/historial` lists patients (grouped by their phone key) with visits, notes and the next appointment. `/admin/historial/[key]` shows each visit with its reason and clinical note. Clinical notes are stored per visit (`AppointmentNote`), and the notes dialog is shared between the agenda and the patient page (`src/components/admin/VisitNoteDialog.tsx`). `Appointment.patientKey` is set on every booking. Web bookings require a phone (`phone_required`).
- **Phone key normalization**: a WhatsApp mobile (`521` + 10 digits) and a 10-digit number without country code both map to `52` + 10 digits (`src/lib/patient-key.ts`).
- **Bookable vs information-only items**: `isBookable` (`src/lib/bookable.ts`) is tenant booking on AND `Product.requiresBooking`. The web cards, the product page and public booking use it. The bot gets `bookable` per item from `bot/context`; `bot/availability` and `bot/book` refuse other items with `not_bookable`. The bot prompt lists bookable services and information-only items separately, and includes the opening hours. `local-utils/backfill-requires-booking.mjs` (dry run by default) sets `requiresBooking` on services of tenants with booking on. Items of tenants with booking off are information-only from now on.
- **WhatsApp AI Bot (n8n)**: `local-utils/n8n-chat-workflow-v2.json` answers questions about services and prices, checks availability, books, lists, cancels, and reschedules appointments. The tenant is resolved from the Evolution instance name. Backed by new internal routes `POST /api/internal/bot/{context,availability,book,my-appointments,cancel,reschedule}` (`src/lib/bot.ts`).
- **Appointment reminders**: `POST /api/internal/reminders/run` sends one reminder per appointment for the closest reached offset. Driven by `local-utils/n8n-reminders-workflow.json`, which runs every 15 minutes and does not use an LLM.
- **Reminder settings on Tenant**: `remindersEnabled`, `reminderOffsetsMinutes` (default 24 h and 2 h). `Appointment.remindersSent` tracks what was sent.
- **Bot token reporting**: the bot reports its model usage to `POST /api/internal/tokens/report`, so the tenant's credits reflect bot usage.
- **Bot workflow documentation**: `local-utils/N8N_WHATSAPP_BOT_DOCUMENTATION.md`.
- **Workflow check script**: `local-utils/check-n8n-workflow.js` validates connections and node references.
- **Country code helper**: `src/lib/phone.ts` (`PHONE_COUNTRIES`, `DEFAULT_DIAL_CODE`, `buildFullPhone`, `splitFullPhone`).
- **Minimal UI skill**: `.claude/skills/minimal-ui/` (SKILL.md, `references/style-spec.md`) and scripts in `local-utils/minimal-ui/`.

- **Calendar sync layer**: `src/lib/calendar-sync.ts` (busy periods and create, update, delete of the mirror event for Google or Outlook), `src/lib/microsoft-calendar.ts` (Microsoft Graph event calls) and `src/lib/appointments-service.ts` (one booking pipeline for the web and the bot).
- **Appointment fields**: `externalProvider`, `externalEventId` and `customerEmail`. `googleEventId` stays for one release.
- **Backfill script**: `local-utils/backfill-appointment-calendar-links.mjs` copies `googleEventId` into the new fields.
- **Clinic time helpers**: `src/lib/clinic-time.ts` (`clinicDateTime`, `clinicTimeOf`, offset `-06:00`).
- **Outlook card** is visible again in `/admin/apps`. It shows a reconnect notice when the stored connection lacks write access (`integrationsUi.outlookReconnect`).
- **API error code** `calendar_sync_failed` (HTTP 502), translated in `t.apiErrors`.

- **Per-contact bot switch**: `WhatsAppChat.botEnabled` and `botPausedReason`. CRM toggle in the chat header (`PATCH /api/apps/whatsapp/chats/[id]`), owner send box (`POST /api/apps/whatsapp/chats/[id]/send`), and n8n check `POST /api/internal/bot/contact-status`. Owner messages from the phone pause the bot too. The bot's own replies (and their echoes) do not.
- **n8n workflow nodes**: `Get Contact Status`, `Guard: Bot Enabled`, `Guard: Owner Message`, `Store Owner Message`.
- **Shift script** `local-utils/shift-web-appointments-utc-fix.mjs` (dry run by default, `--write` to apply).
- **Booking lock**: `pg_advisory_xact_lock` per tenant and clinic day in `src/lib/appointments-service.ts`.
### Changed
- `PATCH /api/tenants/business`: `whatsappNumber` is required and must be `+` followed by 8 to 15 digits. The business profile page enforces the same rule. Existing tenants without a number must add one on their next save.
- `createCalendarEvent` adds attendees only when an attendee email is given.
- Google Calendar: `updateCalendarEvent` (reschedule) and `deleteCalendarEvent` (cancel). A missing event (404/410) is not an error on delete.
- Bot prompt: greets only on the first message, lists services when asked for prices, and follows privacy rules that keep technical details and other customers' data out of replies.

- n8n bot checks fail closed. `Get Contact Status`, `Get Pending Messages` and both guards stop the run when a check fails, instead of letting the bot answer.
- **Route check** `local-utils/check-prod-routes.mjs` probes every API route the workflows call. Run it after each deploy.
- Web availability uses the same busy check as booking (native appointments and the connected calendar).
- A logged-in admin's web booking goes to a guest account from the form email. Logged-in customers keep their own bookings.
- `sendWhatsAppMessage` accepts a full JID, so `@lid` chats can receive replies.
- n8n: the bot records its reply before sending it, and the send reads the text from `Clean Reply`.
- `POST /api/appointments` and the bot `book` route use the shared service. Web bookings check conflicts against native rows and the connected calendar and return 409 `slot_unavailable` on a conflict.
- `PATCH /api/appointments/[id]`: a date change moves the mirror event and restarts reminders (admin edits skip the conflict check). CANCELLED or NO_SHOW deletes the mirror event.
- `DELETE /api/appointments/[id]` deletes the mirror event before the row and returns 502 `calendar_sync_failed` if that fails.
- Bot `cancel` and `reschedule` sync the calendar through the shared service and now support Outlook as well as Google.
- Web bookings store only the patient's reason in `notes`. Name and phone stay in their own columns and appear in the calendar event description.
- Microsoft OAuth scope is `Calendars.ReadWrite` in start, callback and token refresh. Existing Outlook connections must reconnect.
- `GET /api/appointments/availability` compares slots in clinic time.

### Fixed
- Duplicate appointments in `/admin/citas` when a booking also existed as a calendar event. A calendar event that mirrors a native row is now hidden, in both the agenda and `/api/calendar/events`.
- Booking times were sent as UTC. A 17:00 slot was stored as 11:00 Mexico time, and availability compared UTC hours. Booking now uses clinic time.
- A booking made while logged in as the admin was attributed to the admin account, and the CRM showed the admin email. The customer's email is now stored in `customerEmail`.
- The "Motivo" text showed `reason | Tel: … | Paciente: …`. The notes now hold only the reason.
- Bot tools failed with "Instancia de WhatsApp no encontrada". Tool and code nodes read the webhook data with `$('Extract Message').item`, which n8n cannot resolve there. They now use `.first().json`.
- The agent failed with "Received tool input did not match expected schema" when an output parser was connected. The bot no longer uses one.
- Replies sent by the bot could be logged as empty in the conversation history.
- Booking form: the phone field now validates the number on submit (country code plus digits) instead of accepting any text.

### Pending
- `npm run db:push` is needed for the reminder fields. Not applied yet.
- WhatsApp Cloud API (Meta) migration is not started in code.
- Dark mode contrast with a very dark tenant primary (for example `#000000`): the sidebar title, the active nav icon, the booking step numbers and the selected booking date lose contrast on the dark background. Decide between automatic text color and a lightened primary on dark surfaces, or fix only these spots.
- Four photo overlays (carousel, product card, social campaign image) keep their gradient scrim on purpose. Confirm with the user before removing.
- Social campaign "Nueva campaña" is still a page view, not a modal.
- API error codes not done yet: `checkout/verify-payment`, `checkout/confirm`, `pedido/[id]`, `orders`, `credits`, `apps/connect/whatsapp`, `apps/facebook/post`, and `tenants/check-slug` (returns codes but is not typed). `/api/internal/*` and webhooks stay as they are on purpose.
- `CustomerAppointmentsList` cancels silently on failure (no message shown).
- Six `confirm()` calls and one `alert()` still use native dialogs. The `ConfirmModal` replacement is optional.
- Visual check pending in light and dark mode at 375 px, with a non-black primary and a custom font.
- `npm run db:push` also adds `externalProvider`, `externalEventId` and `customerEmail` to `Appointment`. After it runs, execute `node local-utils/backfill-appointment-calendar-links.mjs`.
- Outlook connections made before this change must be reconnected to enable event sync.
- Web bookings made before the clinic-time fix are stored 6 hours early. Correct them with `local-utils/shift-web-appointments-utc-fix.mjs` (dry run first).
- `npm run db:push` is needed for `WhatsAppChat.botEnabled` and `botPausedReason`. Not applied yet.
- Re-import `local-utils/n8n-chat-workflow-v2.json` into n8n. The file is not tracked by git; the pre-change copy is only in the session scratchpad.
- Web bookings made before the notes change keep the old "Motivo" text.

---

## [2.1] — 2026-10-17

### Added
- **Unified Scheduling Hub (`/admin/citas`)**: Single unified agenda with interactive mini-calendar and normalized multi-source event list merging native CRM bookings with external Google Calendar and Microsoft Outlook events.
- **Business Verticals & Service-Based Commerce**: `BusinessVertical` (`ECOMMERCE`, `HEALTH`, `PETS_HOTEL`, `TOURISM`) supporting services without physical inventory, appointment booking (`/agendar/[slug]`), and patient portal (`/mis-citas`).
- **Automated WhatsApp Patient Confirmation**: `PATCH /api/appointments/[id]` automatically notifies patients via WhatsApp when an appointment is confirmed by the provider.

### Changed
- **Evolution API Instance Configuration**: Strictly enforced required creation and sync flags: `MESSAGES_UPSERT`, `webhookBase64: true`, `rejectCall: true`, `groupsIgnore: true`, `readMessages: true`, `alwaysOnline: true`, `readStatus: false`.
- **WhatsApp QR Modal Handshake**: Replaced disruptive socket connect polling with non-invasive `fetchInstances` state checks (`connectionStatus === "open"`, `ownerJid`), resolving modal hanging upon mobile scan and enabling auto-close in 1.2 seconds.
- Consolidated `/admin/calendario` to redirect directly to `/admin/citas`.
- **Vertical-Aware Admin Sidebar**: `AdminSidebar` now hides the "Pedidos" nav item for service-only verticals (`HEALTH`, `TOURISM`, `PETS_HOTEL`). Only `ECOMMERCE` tenants see the orders link. Controlled by a new `isOrders` flag on `NavItem` filtered by `isEcommerce = vertical === "ECOMMERCE"`.
- **Vertical-Aware Public Storefront Navbar**: `(public)/layout.tsx` now passes `vertical` from Prisma to `<Navbar isEcommerce={...}>`. For non-ecommerce tenants, the shopping cart icon, mobile cart drawer link, desktop "Mis Pedidos" pill, and mobile "Mis Pedidos" link are all hidden — keeping the UI focused on service booking (`/mis-citas`).

---

## [1.2] — 2026-07-21

### Added
- Interview date + time picker in `ScheduleInterviewModal` — sessions now expire at 23:59:59 local on the selected interview date.
- `interviewDate` (YYYY-MM-DD) and `interviewTime` (HH:MM) fields persisted to Firestore session doc.
- Fullscreen AI evaluation loading overlay in `Room.jsx` — blocks UI during report generation with stage-by-stage progress (closing → generating → saving → auditing).
- Multi-agent SDLC team scaffolded under `.agents/` — Orchestrator, BA, Architect, Designer, Dev, Code Reviewer, Tester, Security, DevOps, SRE, Docs.

### Changed
- Session TTL logic changed from fixed 3-hour window to end-of-selected-day expiry.
- "Ask Claude now" / "Ask Claude anything" AI co-pilot UI renamed to **Presto AI** across all components, document titles, and locale strings.
- `generatingReport` locale key updated to "Generating AI Report…".

### Fixed
- Positions page loading indefinitely ("Loading…") — resolved in `PositionsManager.jsx`.

---

## [1.1] — 2026-07

### Added
- Jitsi mirror fallback system (element.io → jit.si).
- Mute sync: Jitsi mic mute state disables `useTranscription`.
- Session auto-completion bug fix: leaving video call no longer sets `status: 'completed'`.
- Link regeneration modal (`RegenerateLinkModal`) in Room + PositionDetail.
- Favicon + PWA manifest.
- EN / ES internationalization (react-i18next).

---

## [1.0] — 2026-07

### Added
- Initial release: login, admin dashboard, positions CRUD, interview scheduling, live room (transcription + Q&A + challenges), session evaluation, CV pre-screen analysis, candidate comparison.
