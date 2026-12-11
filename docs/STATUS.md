# Estado, pendientes y bitácora

> Movido desde `CLAUDE.md` el 2026-11-20 para que no se cargue en cada mensaje. No lo lee Claude por sí solo: ábrelo cuando la tarea toque pendientes, producción o QA.

### Pending: shared spaces for simultaneous visits (2026-12-10, branch `feat/concurrent-appointments`, PR #227, commits `ebdbbf9` and `08ef49c`, not merged)

- `prisma/sql/39-shared-spaces` **applied to production on 2026-12-10** (PostgreSQL 17.6) after a verified `pg_dump` backup kept outside the repo (`prod-before-39-shared-spaces-20261210-223608.dump`, 624 KB, listed with `pg_restore --list`). Applied in one transaction: `resources` and `product_resources` created, indexes, foreign keys, the two CHECK constraints and row level security on. Before and after: 3 businesses, 21 products and 62 visits unchanged. The code of PR #227 can merge now (database first); it still needs the open items below.
- Phase 1 only (one space per service, one place per visit). Later phases, in order: several spaces per service (a room and a teacher; the join table already allows it), several attendees in one session (a class of 12; check what the existing `Product.capacity` holds before reusing it), choosing a doctor or chair per person with separate calendars (only when a client asks).
- Checked on the demo environment (disposable PostgreSQL 18, 2026-12-10): up and down, panel and bot simulations with a full agenda (36 checks, script kept outside the repo), the service and spaces screen in the browser. Rule and wiring tests: `tests/slot-capacity.test.ts`, `tests/shared-spaces.test.ts`.

- Decision 2026-12-10, merged in PR #230 (2026-12-11, 00:01 UTC): an exclusive service (no space) is refused by any visit that overlaps it, shared or exclusive; a service with a space is refused by an exclusive visit at that time, and otherwise by its places. Found with the newy consultorio: a colposcopy was allowed at the same hour as a consultation that used the room. Business side still open for newy: a doctor who sees one patient at a time should be a space with 1 place used by all her services, or the places rule still allows two consultations at once.
- Calendar mirror fix, merged in PR #229 (2026-12-10, 23:34 UTC): the event of a live visit made in the app (bot, panel, web) no longer counts as a second busy time in the busy lookup, for Google and Outlook. Imported visits keep their own rule. Found with newy: a 30-minute consultation blocked a vaccine at the same hour twice. Not checked yet on a real Google or Outlook calendar in production.
- Why a time is refused (commit `08ef49c`): the panel answers `slot_same_patient`, `slot_space_full`, `slot_calendar_busy` or `slot_unavailable` (exclusive). The web (`/agendar`) and the bot still answer the generic `slot_unavailable`: decide whether they get the same messages.
- Open before merge: (1) the checkmark of checked `check-themed` checkboxes is white and disappears on pale tenant colors, in light and dark mode (option A: `--on-primary` checkmark; option B: native checkbox with `accent-color`); (2) `npm run build` not run (it shares `.next` with the dev server); (3) verified production backup and approval for `up.sql`, applied before the code.

### Changed with it: WhatsApp permission for reminders (2026-12-10, same branch and PR #227, commit `ebdbbf9`)

- Panel: the box "El paciente aceptó recibir mensajes…" in Nueva cita now starts ticked (the assistant books on the patient's behalf; clear it when the patient declined). Web `/agendar` stays unticked: the customer ticks it.
- Bot: a visit booked for another person now also records consent (`WHATSAPP_BOOKING`), because letting someone book for you is accepting the reminder. Open risk, accepted by the owner: the server cannot check that the bot showed the other person's number and got a yes first (that lives in the n8n prompt), so a mistyped number would get one reminder. The opt-out ("stop") blocks the rest. Not tested against the demo bot yet; no test fixes this rule. Details: `whatsapp-messaging.md`.

### Pending: items a person handles (2026-12-07, branch `feat/item-staff-handoff`, not committed)

- `prisma/sql/37-product-bot-handling` is NOT applied to any database. Before the code is merged: verify on a throwaway PostgreSQL, take a verified backup, get approval, apply (database first).
- A local dev server pointing at production fails on product queries until the SQL is applied there.
- n8n changes to paste by hand after the deploy: delivery kept outside the repo (`~/.n8n-backups/item-handoff/`).
- Browser check not done: product form (handling selector, disabled booking box, price note), storefront of a handled item, chat button.
- 29 tests already fail on `main` (not from this change).

### State on 2026-12-06, checked against `main` (`091f7b9`)

Read-only check: no open pull request; the suite on `main` has 1887 tests, 1881 pass, 0 fail, 6 skipped. Every branch named in a section title below is merged: the title is history, the text under it says what is still open.

| Ticket | In production since | Still to do |
|---|---|---|
| #182 WhatsApp files in the panel | PR #188 (2026-11-27, 07:47 UTC); origin and fetch at arrival in PR #195 (09:56 UTC) | Production cases A1 to A14 (one run so far), the isolation case with a second business, the security scan, the privacy text |
| #154 webhook without the file | PR #195 and PR #196 (2026-11-27, 11:16 UTC); on for every business since #213 | Three checks after the #213 deploy: the next reminders run applies the webhook to every connected line not yet marked, with `media.webhooks.notOpenAfter` 0; the next message with a file reaches the workflow without the file; zero workflow executions with a file in the 24 hours after. The workflow delivery for stickers, view once and the round video note is not pasted |
| #198 agenda reads every page of Google events | PR #202 (2026-11-30) | Outlook paging (no ticket yet) |
| #189 imported visits never write to the calendar | PR #203 (2026-11-30) | Each business imports its own history. The owner ran the demo in production on the test business (the owner's word, 2026-12-06): an imported visit followed the calendar on each sync and the bot recognised the patient |
| #201 "Importar desde tu calendario" | PR #204 and PR #205 (2026-11-30); on for every business with bookings and Google Calendar connected, no server switch | QA guides to rewrite |
| #207 import screen on touch screens | PR #209 (2026-12-01) | Check on a real iPhone (0 of 14 cases run) |
| #206 address text and map point | PR #208 (2026-12-03) | Confirm `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` in the hosting, then check in production |
| #210 calendar events are not visits | PR #211 (2026-12-04, 00:07 UTC) | Screen not seen in production; Outlook not tested |
| #177 minors when booking | Database `prisma/sql/38-minors-policy` applied to production on 2026-12-08 at 06:44:55 UTC, after a verified backup (3 businesses and 18 visits, existing rows unchanged, every business on `ALLOWED`). Bot change published on 2026-12-08 at 07:20:44 UTC (version `fa06ddf2`, before it `03d0325e`); one real booking of a registered adult on the test business with the app of that day answered `success: true`. The app code (PR #218) merges after both | The round on the test business after the deploy, with WhatsApp connected: a new patient and every minors case (bot, web, panel, import, reminder and confirmation) |

- **Chat workflow**: the live version (`0f213d5e`, saved 2026-12-04 00:41 UTC) carries the rule "list the visits in the same turn" (seen in one real execution). Its documentation and test in `n8n/docs/` are pending. Second part, not started: `bot/context` returns the number's next visits on every turn.
- **#154 measured in the workflow's executions on 2026-12-06** (read-only): for the two businesses on the old list no file reached the workflow after 2026-11-27; one execution of 2026-12-05 from a business that is not on the list still carries the file. 17 stored executions hold a file (the oldest ones were pruned); deleting them is the owner's step.
- **Test business**: its WhatsApp line was disconnected by the owner (seen 2026-12-06: only Google is connected). Disconnecting deletes the line's row, with the bot's identity text. A test with real messages needs the line connected again.
- **Closed without a change on 2026-12-06** (owner): #199 (the clinic's line is disconnected until its history is imported; open it again if the delay comes back) and #190 (each business decides what a calendar color means). #200 is paused.
- **Rotation pending**: on 2026-12-03 the internal key and the database password were shown in clear in two local terminals. The owner rotates them after the import round (see also "Keys exposed in public history" below).

### Pending after ticket #182, WhatsApp files in the panel (updated 2026-12-06; PR #188, PR #195 and PR #196 are merged)

**In production, on for every business since #213 (no list).** PR #188 (`dd819c3`) merged on 2026-11-27 at 07:44 UTC and deployed at 07:47 UTC; `prisma/sql/36-whatsapp-media` is applied to the real database (catalogue checked: two tables, row level security, three enums). The store variables are published since 2026-11-27. Since #213 no code reads the old list variable that named the test business and the clinic: the owner can delete it from the hosting (it cannot be read from here). Detail of the feature: `.claude/rules/newaigent/whatsapp-messaging.md`, section "WhatsApp files in the panel". Evidence of the local test: `docs/qa/182-archivos-panel-whatsapp.md`. Plan: `.claude/plans/182-archivos-panel-whatsapp.plan.md` (v12).

Merged in PR #195 (2026-11-27, 09:54 UTC) and PR #196 (11:16 UTC):
- The production origin (`wa-media-origin.ts`), the fetch at arrival from `whatsapp/sync` (3 MiB, 6 s for the whole attempt), the round tied to the run's clock (45 s, 20 s per file), no retries for a business that is off, a message gone from the connection closes `FAILED` `message_not_found`, the "too large" notice says where to see the file.
- #154 by the list (PR #195). On the test line the call was accepted but the webhook kept the file: the connection keeps `webhookBase64` in memory until the line connects again. One manual restart of the test line (10:44 UTC, owner's yes; 200 in 84 ms, "open" within 3 s) fixed it: the next photo and the 2.1 MB video arrived without the file in the webhook and were stored. PR #196: the round restarts the line once after the call and marks only when it is open again (at most 2 tries per change).

How a business is on since #213 (no list, no switch per business):
- Every business is on by existing. Keeping files needs only the five `WA_MEDIA_STORE_*` variables, pointing to the production bucket (not the `-test` one); without them nothing is kept and the webhook still goes without the file.
- After the deploy, the next round applies the webhook to every connected line not yet marked and restarts each once: in the reminders run's answer, `media.webhooks.applied` equals those lines and `notOpenAfter` 0 (also logged as `[wa-webhook] webhook change`); then the next message with a file must arrive without the file in the webhook (n8narch reads it; the three checks are in the #154 row above).
- Tests with the owner's phone on the test business: `.claude/local-test/qa/182-produccion-guia.md`.
- `EVOLUTION_WEBHOOK_SECRET` must exist in the hosting: without it the round never applies the webhook (it never sends it unsigned). n8narch read on 2026-11-27 that the live workflow's webhook asks for no authentication: separate security finding.

Gates still open:
- **Node 22 or later in the hosting** (`AbortSignal.any`, used by the deadlines of this branch). `package.json` pins no `engines`; the hosting no longer deploys Node 20, so it does not block today.
- **`/ecc:security-scan`**: not run (needs Context7, owner's rule of 2026-11-25). The two storage packages (`@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner` 3.1166.0, exact) were installed with the owner's explicit yes without the Context7 check. This branch adds no package.
- A read-only mode for the WhatsApp adapter, so a local app can read from a live line without being able to disconnect it (the owner said "todavía no").
- A second test business switched on, for the isolation test in the deployed app.
- Privacy notice and terms: files sent by WhatsApp are kept up to 30 days, a hidden file is destroyed within 30 days at most, the private store is named. For the owner's legal adviser. The clinic entered the list on 2026-11-27 and the text is still pending.
- n8n delivery (pasted by the owner): let stickers, view once and the round video note through the file guard. Not pasted on 2026-12-06 (the four nodes equal their "undo" text). 17 runs of the workflow keep patient files in their execution data (n8narch, 2026-12-06; they were 22 on 2026-11-27, the older ones were pruned); deleting them is the owner's step.

Not measured: availability of a file one hour and one day after it was sent (the 26-nov photo and video are past 24 h; read-only measurement waits for the owner's yes); videos of 10 to 16 MB; voice notes recorded on iOS; a restart of a line with real traffic (the test line had none).

Separate tickets found on 2026-11-27: "Desconectar" deletes the whole `connected_apps` row (bot context, risk state; 23 queries in 13 files assume "row = line"); `connect/whatsapp` builds the webhook address from `N8N_WEBHOOK_BASE_URL` even when it is missing ("undefined/…") and applies an unsigned webhook when the secret is missing.

Follow-up tickets to open (drafts with the owner): keep a chat file in the patient history beyond 30 days; destroy the copy when the patient deletes the message for everyone; tell the owner when the store is full; serve the files under the platform's own domain; a business that disconnects its line stops seeing its whole chat history in the panel; `whatsapp_messages.type` only tells images apart.

### Pending after switching off Google sign-in (2026-11-24; merged in PR #184 on 2026-11-25)

- Google sign-in (`/login`, `/registro`, NextAuth provider) is commented out until #151 is fixed. Closes the entry point; does not fix #151.
- #151 still open: read-only query of users with a Google account and their business (to know if any customer already landed in the wrong one). Fix before turning Google back on: business from the host, existing users searched inside that business only.
- Customer sign-up is closed (`/registro` 404, `POST /api/auth/register` 404, login link commented out). Open question for the owner: a visitor without a session who reaches `/carrito`, `/checkout`, `/mis-citas` or `/mis-pedidos` lands on `/login` with no way to create an account.
- Other paths that still create CUSTOMER users (not changed): `POST /api/appointments` (web booking, guest), `internal/bot/book` (WhatsApp, guest), `internal/triage` (guest), `src/lib/panel-appointments.ts` (panel agenda, guest) and the Google adapter in `auth.ts` (provider off). Guest accounts use a placeholder email and have no password, so they cannot sign in.
- Customers who signed up with Google before cannot sign in now unless they use `/recuperar` to set a password (to verify with a real case).

### Pending after the WhatsApp disconnect in two steps (2026-11-24; merged in PR #185 the same day)

- `doctorgcenter` (state of 2026-11-24, not checked again): its instance was `close` in Evolution and its row was still in the database. The line was linked again on 2026-11-28 and disconnected minutes later (#199); read its row before acting on this note.
- Background sweep (option B): finishes disconnects that the owner left half-way. Needs an approved scheduler (n8n workflow or Vercel cron) and a deploy.
- Browser check not done: the redirect after connecting, the owner number that arrives in time, and a disconnect that continues across pages.
- Confirm the Evolution logout and delete endpoints and the key each one uses on a test instance (sources so far are third-party).
- Check that the QR screen and `tenant-context` (read by the bot) do not overwrite or misread `waStatus = disconnecting`.
- The local `.env.local` pointing to the demo is kept outside the repo (restore it to go back to the demo).

### Pending after the #146 fix (2026-11-24; merged in PR #183 the same day)

- Session vs host guard is in production since PR #183. The manual plan `docs/qa/146-sesion-vs-host.md` (newy with writes, doctorgcenter read only) has no run on record.
- Cost: one primary-key read of the session's business per session read on a business host (none on the root domain or localhost).
- Open: one session per browser (option B, separate ticket); blind cross-subdomain POSTs; a locked session (`{expires}`) still reads as signed in for the browser client (not part of #146).

### Pending after the WhatsApp disconnect fix (2026-11-24; merged in PR #180 the same day)

- Disconnecting WhatsApp now deletes the Evolution instance before the app row (`src/lib/whatsapp-disconnect-service.ts`). The logout/delete endpoints and the key each uses come from third-party docs (the official Evolution v2 pages returned 404 on 2026-11-24); there is no check against a test instance on record.
- The 23 failing tests of that day (`n8n-p0-nodes`, `person-request`) are fixed: the suite on `main` has no failure on 2026-12-06.

### Pending after the wave of 2026-11-23 (branch `fix/ola-23-nov`, plan `.claude/plans/ola-23-nov.plan.md`)

- **Real WhatsApp checks (deploy done)**: PR #137 is in production since 2026-11-22 01:20 UTC (`55bfa3d`), so the bot changes (#128 `bot/context`, #129 `bot/help`, #74 reply to SI) already reach WhatsApp. Checks C1-W, C2-W, C4-W of the plan (guide `docs/qa/ola-23-nov-humo-lunes.md`), from the test number `…2968`. Never use `…1960` (the number in newy's business profile) as a test patient; newy's connected WhatsApp line is `…1714` (since 2026-11-20 07:35 UTC).
- **#141 booking limit is TOTAL (2026-11-22)**: max 3 active future visits per person (bot and public web, not the panel, not `bot/reschedule`); it replaces the per-day limit of #155 that allowed three visits every day. Refs #141; merged in PR #158 (2026-11-23).
- **n8n by hand**: `n8n/docs/cambios-n8n-2026-11-23.md`. Most urgent: #129, because the agent still promises "una persona del equipo te dará seguimiento" in the same reply when the app answers `not_requested` (only a booking for someone else with no request, name or complaint). The prompt keeps "molesto o enojado".
- **#127 not done**: recalculating booked visits and moving calendar events when the zone changes. Only the review, the confirmation and the address check shipped.
- **#128 friction left**: a patient stored as a nickname ("Anita") who gives a full name with another first word ("Ana Garza") still gets `patient_phone_required` (#72 compares first names).
- **newy data, left as is**: its saved cancellation text starts with `[Zona horaria]` glued to "Hola" ("hora de MonterreyHola…"). Its zone moved Cancún → America/Monterrey on 2026-11-20 (approved test of C2).
- **Test visits on newy**: the visits of November no longer exist. newy's visits, chats and bot memory were emptied four times on 2026-12-03 and 2026-12-04 for the import demo, each time with a backup kept outside the repo.
- **Improvement, not a bug**: `/ubicacion` shows no WhatsApp preview card (it redirects straight to Google Maps).
- **Admin dark mode**: the panel does not follow the system dark mode (`<html class="light">`); not checked whether it is by design.

### Pending after QA 2026-11-20

- **`prisma/sql/33-chat-messaging-reactivation` is applied** (2026-11-20). Keep the rule for later changes: the sync route upserts `whatsapp_chats` without a `select`, so Prisma reads every column of the schema, and a column the code knows but the database lacks makes every incoming WhatsApp message fail to sync.
- **The two current businesses** (doctorgcenter, newy) must change the reminder lead or the quiet hours; their reminders card opens with the quiet-hours error.
- **n8n chat workflow, read-only review of 2026-11-20** (prod `NewAigent - WhatsApp Bot (Chat)`, updated 2026-11-20 04:52 UTC; stage has the same 47 nodes). Every send node already calls `POST /api/internal/whatsapp/send` (reply, greeting, confirmation, credits, failure), so the policy, kill switches, breaker and opt-out apply to the bot. Changes for the team to paste by hand are in `n8n/docs/cambios-n8n-2026-11-20.md`:
  - `request_human_help` must **not** offer `opted_out`; the server now refuses it from `bot/help` and `bot/handoff` (`SERVER_ONLY_REASONS` in `src/lib/help-handler.ts`). Only the inbound detection in `whatsapp/sync` raises it.
  - *Send WhatsApp Reply* sends no `messageKey`, so a retried execution can deliver the same reply twice; *Write Bot Message* stores it under `'bot-' + Date.now()`. Both should use `'bot-' + <inbound message id>`.
  - *Write Customer Message* (sync, which records an opt-out) and *Get Contact Status* run in parallel, so the agent still answers the "BAJA" message (credits spent). The app now answers that blocked reply with **200 `blocked: true`** (`botSendResponse`, `src/lib/messaging/bot-send-response.ts`), so n8n no longer alerts the owner ("Alert Owner: Bot Failure") or raises `send_failed`, and sync does not store a bot reply for an opted-out chat (`skipped: "opted_out"`). Chaining *Write Customer Message → Get Contact Status* removes the wasted agent call.
  - **The Webhook node has no authentication** in prod or stage; the "Guard: Webhook Secret" described above does not exist. Anyone with the URL can inject messages. Enable *JWT Auth* (HS256, secret `EVOLUTION_WEBHOOK_SECRET`) only after the variable is set in each Vercel project and every existing instance's webhook was re-set with `jwt_key`; before that, enabling it drops every message.
  - A bot reply blocked by a kill switch or a paused number is not delivered but is still stored by *Write Bot Message* (only the opt-out case is skipped).
- **Keys exposed in public history** (`EVOLUTION_API_KEY`, `INTERNAL_API_KEY`, `OPENROUTER_API_KEY`, commit `dade484`): rotation not done.
- **Cancellation notices at night**: a release or a panel cancellation inside the quiet hours is not urgent, so its notice waits for the morning (the slot is already free). Decided on 2026-11-20 to keep it that way for now; the quiet-hours check covers reminders only.
- **Business hours edited in `/admin/negocio`** are not checked against the quiet hours; a new conflict shows the next time the reminders card is opened. The night-hold rule above keeps such reminders from passing their deadline.
- **Morning backlog**: reminders held overnight drain at 3 per number per 15-minute run (12 per hour). A busy clinic could get some after their deadline; the deadline rule makes them go out at night instead only when the deadline comes before 08:30.
- **Opt-out detection** covers Spanish phrases plus "stop" and "unsubscribe"; other English phrases are not detected. The gateway finds a contact's opt-out by its `521…@s.whatsapp.net` JID only (all 13 chats on 2026-11-20 use that form); an `@lid` chat is not matched.
- **UI checks still to do in a browser**: the opt-out band in a chat, the quiet-hours error in the card and the agenda spinner, with a light and a dark tenant color, dark mode and phone width. `local-utils/minimal-ui/` is not present on this machine, so its audits were not run.
- **Privacy text**: the business notice says that a patient can stop messages by replying BAJA or STOP. It does not say that messages require consent, because in SHADOW mode they do not yet.

## Schema changes applied (history)

Later folders, applied to production: `prisma/sql/38-minors-policy/` (`tenants.minorsPolicy`, `appointments.companionName`, ticket #177): additive, tested on the local mirror (diff before, after `up.sql`, after `down.sql`), **applied to production on 2026-12-08** at 06:44:55 UTC after a verified backup; 3 businesses and 18 visits unchanged, every business on `ALLOWED`. `prisma/sql/36-whatsapp-media/` (two tables with row level security and three enums, ticket #182; catalogue checked on 2026-11-27), `prisma/sql/33-chat-messaging-reactivation/` (2026-11-20), and `30-whatsapp-ban-prevention`, `31-whatsapp-outbox`, `32-whatsapp-risk`, `34-message-key-per-tenant` and `35-message-key-drop-global` (applied in November per the team's notes; not checked again for this line). The tickets #189, #198, #201, #206, #207 and #210 changed no table. Done so far: `prisma/sql/29-tenant-time-zone/` (`tenants.timeZone`, `tenants.timeZoneSource`, ticket #111): additive with defaults, tested on the local mirror (diff before, after `up.sql`, after `down.sql`; existing tenant rows unchanged), **applied to production** (confirmed read-only on 2026-11-18: both columns exist). `resolveBotTenant`, the reminders, the booking routes and both layouts select `timeZone`. `prisma/sql/28-help-requests/` (help state on `whatsapp_chats`, including `helpAssignedAt`, `users.whatsappNumber`, `tenants.helpEscalationMinutes`): additive; tested up, down and up again on the local throwaway database (an existing chat keeps the bot on and priority 0); **Applied to production on 2026-11-18** after a verified `pg_dump` backup (kept outside the repo) and an approval: the chats list, the sync route, `contact-status` and the reminders job read these columns, and they are in place. Done so far: `prisma/sql/27-appointment-soft-delete/` (`appointments.deletedAt`, `appointments.deletedById`, table `appointment_trail`, ticket #103): additive, tested on the local mirror (diff before, after `up.sql`, after `down.sql`; `down.sql` refuses while any visit is deleted or any trail row exists), **applied to production** (confirmed read-only on 2026-11-18: both columns and `appointment_trail` exist). Every appointment query filters `deletedAt`. `prisma/sql/23-user-access/` (`users.isActive`, `users.mustChangePassword` and `users.sessionVersion`, ticket #22): additive, tested on the local mirror (diff before, after `up.sql`, after `down.sql`; existing rows unchanged), **applied to production** (confirmed read-only on 2026-11-18: the three columns exist). Every session read selects these columns. `prisma/sql/19-staff-role/` (`STAFF` value in `UserRole`, ticket #21): **applied to production** (confirmed read-only on 2026-11-18: the enum has `STAFF`). The password reset lookup sends `'STAFF'` to the database. Its `down.sql` refuses to run while a STAFF user exists. `prisma/sql/22-referred-by/` (`referredByKey`, `referredByName` and an index on appointments), applied to the real database on 2026-11-06 after a verified `pg_dump` backup; additive. `prisma/sql/21-patient-intake/` (age, modality and meeting link on appointments, `Tenant.serviceModes`), applied to the real database on 2026-11-06 after a verified `pg_dump` backup (kept outside the repo); verified types, defaults and that the 32 existing appointments did not change. The throwaway-database `migrate diff` check was not run (no test database). The code that reads it is not deployed yet. `prisma/sql/16-reminder-attempts/` (ticket #16). `prisma/sql/17-plan-plus/` (PLUS value in `PlanId`), applied to production on 2026-11-05 after a verified backup; the code that uses it shipped with PR #49. `.env` points to the real database: treat every local write as a production write. A local copy on a separate PostgreSQL 17 server is used to prove `up.sql` and `down.sql` and for local rounds; the copied connection rows hold working credentials, so sends from an app on that copy are real.

## Known Issues / Pending

### Middleware (route blocking)
- **Current state (2026-12-06)**: the root-domain route block list is not active. The old root `middleware.ts` never ran and is no longer in the repo; `src/middleware.ts` only gates `/admin` by role, and the tenant comes from `resolveTenantSlug` (`src/lib/tenant.ts`). See "Tenant isolation" in `CLAUDE.md`.
- History: a rewrite to `/_not-found`, a redirect to `/404` and `x-forwarded-host` were explored for that block list and had problems on the hosting's edge.

### Payments
- Conekta tokenization must be done on the client with `Conekta.js` before calling the backend
- OXXO Pay requires polling Conekta webhooks to confirm payment

### Pending
- **Schema in sync**: verified on 2026-11-02 with a read-only `prisma migrate diff`: `botEnabled`, `botPausedReason` and `businessHours` are already applied. Update 2026-11-10: `whatsapp_bot_memory` is now declared in the schema (`WhatsappBotMemory`) and a read-only `migrate diff` of the real database against the schema is empty (run it with `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script`; the repo's `prisma.config.ts` reads `DIRECT_DATABASE_URL`).
- **Test database**: `.env` and production share one database. A local copy exists for proving schema changes and local rounds (see "Schema changes applied"); periodic backups and `prisma migrate` adoption are pending tasks.
- **Web appointments from before the time fix**: they were saved with UTC time (6 hours ahead). Fix with `local-utils/shift-web-appointments-utc-fix.mjs` (first without `--write`) and manually move the calendar events that get listed.
- **Hardcoded secrets in n8n workflows** (internal key, Evolution API key, OpenRouter key in the social campaign). Move to credentials when n8n allows it, and rotate them. **Exposed in public history (2026-11-18):** commit `dade484` committed `n8n/workflows/*.json` with the live `EVOLUTION_API_KEY`, `INTERNAL_API_KEY` and `OPENROUTER_API_KEY`. The folder is git-ignored now, but the values remain in the public repo's history. Treat all three as compromised; the fix is rotation (Evolution server env, OpenRouter dashboard, Vercel, n8n), not history rewriting. Rotating the internal key cuts the bot briefly unless the readers accept both the old and new key during the switch (14 routes read `process.env.INTERNAL_API_KEY`).
- **Social workflow**: if a publication fails after the text was generated, its tokens are not reported.
- **Pets**: the `pets` table and `appointments.petId` exist in the database, but tests with real data are pending: the database queried on Oct. 26 was empty. `local-utils/check-pets.ts` still needs to be run with a real tenant.
- **Reminders**: in production; the 15-minute run was read in real executions on 2026-11-27 (it also carries the file clean-up of #182). A custom cancellation text and the English language in a real send are not on record as tested (see `.claude/rules/newaigent/reminders.md`).
- **Calendar sync fails silently**: if the connected calendar errors when booking, the appointment is saved only in the database, with no event and no notice.
- **Reminder job race**: if saving `reminderSentAt` fails after a successful send, the next run sends again; there is no lock between overlapping runs. If `releaseVisit` fails after cancelling, the customer never gets the cancellation text.
- **Password reset hardening** (security review 2026-11-06; pre-existing since PR #55, and since ticket #21 it also covers STAFF accounts): the 5-attempt cap can be bypassed with parallel `/confirm` requests (the counter is read, then incremented, and the rate limit is per server instance), so make the attempt count and the code consumption atomic; `/confirm` answers "expired" or "attempts used" only for existing accounts, which reveals them; `/request` takes longer when the account exists (it waits for the WhatsApp send). Minor: a session survives a password change made by the user in the CRM (a `/recuperar` reset now ends earlier sessions), and anyone who knows an email can spam the business WhatsApp with codes. Since ticket #22 a pending code is cleared when the password changes another way (owner card, forced change, owner reset), and a deactivated account gets no code.
- **Session check, what is left** (ticket #22 closed "JWT role is never re-read": the account row is now read on every request): `src/middleware.ts` still trusts the token, `SessionWatch` only runs on a section change, and the read has no cache. See "Authentication and Authorization".
- **Team screen, follow-ups** (ticket #22): a temporary password does not expire by time, only by use or reset; the rate limits of the team and password-change routes are in memory per server instance; staff name and email cannot be edited and users cannot be deleted from the screen; Google sign-in resolves an account by email across all businesses (pre-existing); the STAFF and deactivated block judges only the account Google signs in as.
- **Security review of 2026-11-10, pre-existing and not fixed in #22**: (1) the session cookie is shared by every subdomain of the root domain and the API handlers accept any content type, so a script running on another business's subdomain (for example through an XSS in a storefront) can make a signed-in owner's browser send a blind POST or PATCH to any owner API; it cannot read the answer. Fix for all routes: reject mutating requests whose `Origin` host differs from the request host, and require `application/json`. (2) Credentials sign-in has no attempt limit. (3) Booking by email (public `POST /api/appointments`, `bot/book`) links the visit to whichever user has that email, including a STAFF account; panel bookings (ticket #103) no longer do: they always use the phone's guest account. (4) A user's own password change does not end their other sessions (only an owner reset, a deactivation and `/recuperar` do).
- Row Level Security policies per business (the real database has it ON for every table since at least 2026-11-25, with no policies: it closes the public API roles, it does not isolate businesses; isolation is still app-level filtering)
- Rate limiting on `/api/chat`
- Trial expiry gate: `TrialBanner` and `TrialExpiredGate` exist, but the trial expiry gate in the admin layout still does not fully block all routes

### Plans, tools and billing: pending (as of 2026-11-05)
Built on branch `feat/plan-plus-tools`, merged in PR #49 (2026-11-05). Database changes applied to production: `prisma/sql/17-plan-plus` (PLUS value) and `prisma/sql/18-enabled-tools` (`tenants.enabledTools`), each after a verified backup.

Do not set a business to PLUS until the code that understands PLUS is live.

- **Browser check of the plan work** (deployed with PR #49). Run it on a real login: sidebar, App Store cards, activation, locked pages, the 403 responses, and the checkout in MXN and USD.
- **Live Stripe prices.** The Plus prices in `.env` are test-mode prices. Production (Vercel) needs live-mode IDs for `STRIPE_PRICE_PLUS_MONTHLY` (MXN, $899) and `STRIPE_PRICE_PLUS_MONTHLY_DLLS` (USD, $49), plus the matching live Start and Pro prices.
- **Mexico Start price.** The Stripe price for Start in MXN reads $500, but the published price is $499. Confirm which one is right.
- **"View plans" upgrade path (later phase).** Locked tools show "Contact Newy team" as a plain label for now. Add a billing link or contact channel once the owner decides how plan changes happen.
- **Plus candidates.** The US analysis (`docs/analisis-costos-y-precios-eeuu.md`) compares $39, $49 and $59. $49 was chosen; the 600-conversation Plus quota is an assumption to confirm.
- **Plus annual.** Not offered. Mexico is monthly only, and Plus is monthly only in the US too.
- **Patient history at Plus.** Not built: decision D4 puts full patient history at Pro. A basic visit list at Plus would be a new tool.
- **WhatsApp confirmations.** Locked at Plus (tab and both APIs) and listed as a line in the WhatsApp card. The in-page lock is covered by tests on the API and guard wiring, not on screen.
- **n8n endpoints.** `due` skips tenants below Pro. `context` and `webhooks/social-campaign` are not plan-checked (see the note on the n8n workflow before changing them: a 403 would stop the workflow, and the webhook also carries the AI credit charge).
- **Social Campaigns activation.** It uses its Meta connection, not the owner activation step. Decide whether it should have one too.
- **Owner activation for existing Pro businesses.** A business that moves to Pro starts with no tools turned on, so the owner must activate Patient history and Patients in the App Store. Tell existing Pro customers before the release.
- **Retire old plan values.** CLINICA, VETERINARY and TOURISM are still in the `PlanId` enum. Check the database for rows that use them, then retire them with a manual SQL change.
- **TODO tools promised by the landing, not built:** conversation counter and per-plan limits (250, 600, 1,200), handoff to authorized staff, waitlist and rescheduling, attendance statuses and reports, basic and custom conversation history, follow-up CRM, persistent multi-chat, patient reactivation and loyalty, contact import (Pro), users per plan (1, 2, 3). Build each one, add it to the capability registry, then add its line to the checkout lists.
- **TODO review request by WhatsApp.** After a visit is marked attended, send a WhatsApp message with a "leave a review" link to the business's Google reviews, in the style of a delivery confirmation message (thanks, short text, one button or link). `Tenant.placeId` already exists, so the link can be `https://search.google.com/local/writereview?placeid=<placeId>` (needs `placeId`, so only businesses with a Google Maps address). Decide the plan, the delay, the template (tenant-editable like the reminder texts) and whether it is charged like a reminder.
- **TODO signup with Plus.** The landing Plus card still starts a Pro trial because `POST /api/tenants/register` and `getStripePriceId` only know STARTER and PRO.
- **Plan phase 4 (missing tools).** Conversation counter and limits, users per plan (1, 2 and 3), waitlist, attendance reports, contact import (Pro), team roles, human handoff alert, bot safety protocols, per-product bot guidance, product priority, offers and discounts, Doctoralia integration. Each goes in the capability registry first (scope, plan, verticals, section, AI, built).
- **Plans and billing docs.** The plan file `~/.claude/plans/read-the-businnes-verticals-fluffy-breeze.md` still shows the open decisions as pending; update it when these are closed.
- **Automated tests.** The guards and the registry are covered by `tests/capabilities.test.ts`, `plan-guard.test.ts` and `billing-currency.test.ts`. There are no browser or end-to-end tests yet.
- **Database password.** The production password was pasted in chat on 2026-11-05. Rotate it in Supabase, then update `.env` and Vercel.

---
