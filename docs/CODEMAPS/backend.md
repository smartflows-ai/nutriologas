<!-- Generated: 2026-12-06 (updated in place from 2026-11-14) | Files scanned: 119 route.ts + 181 src/lib | Token estimate: ~1800 -->
# Backend

## Route groups (src/app/api)
```
auth/[...nextauth], auth/register          NextAuth + signup
auth/password-change                       signed-in user changes own password (shared rules: password-change.ts)
admin/users[/id]                           GET/POST staff users, PATCH reset_password|deactivate|activate (permission users.manage, team-api.ts)
tenants/{business,check-slug,register,reminders (PATCH validates texts: known tags, no deadline tag outside confirmation, explicit SI)}
products[/id|/categories]  orders[/id]  pedido/[id]  reviews[/id]  faqs[/id]  carousel[/id]  theme
appointments[/id|/id/history|/availability] -> lib/appointments-service.ts   (GET drops reminderLastError: omitReminderError; status=DELETED lists deleted visits + trail)
appointments POST (panel) | [id] PATCH edit/reopen | [id] DELETE soft | [id]/restore -> panel-appointments.ts (real I/O) -> panel-appointments-core.ts (injected deps)
appointments/{services (bookable, no price), known-patient (rate limited)}   availability ?exclude=<id> (panel session, same tenant)
admin/{historial[/key],pacientes}
admin/import{,/events,/status}             import visits from the Google Calendar (permission appointments.import; 404 without bookings + Google)
apps/whatsapp/media/[id]{,/hide,/restore}  signed link (5 min), hide and restore a chat file (permission whatsapp.chats; 404 for a business that is off)
checkout{,/confirm,/verify-payment}  webhooks/{conekta,social-campaign}
billing/{portal,prices,setup-intent,subscribe,webhook}   credits (GET status, POST Stripe recharge)
chat                                        Newy AI (stream, 402 credit_exhausted)
apps/[provider], apps/connect/whatsapp, apps/oauth/{google,microsoft,facebook}/{start,callback}
apps/facebook/{config,post,products,setup}
apps/whatsapp/{chats[/id[/send]],config,confirmations[/id],messages,status}
campaigns/social[/id|/id/context|/due|/history]
calendar/events   places/{search,details}   upload/cloudinary
```

## Internal (x-internal-key, called by n8n)
```
internal/bot/context        -> prompt data, greetingReply (every greeting introduces), introText (greeting.ownGreetingText: the business's own Tenant.greetingTemplate, or null), "hola" reply from greeting.greetingText (own or default), calendarText, creditExhausted,
                               patient {known,name,age,email}, intake {askName,askAge,askEmail}, modalityMode (IN_PERSON|ONLINE|ASK)
internal/bot/availability   -> at most 3 free hours (availableSlots, hasMore); `after` HH:mm returns the next ones; clear times (no other visit of the same space, slot-check.slotCheckers) before shared ones
internal/bot/book           -> body intake:"v2": patient_info_required / modality_required / invalid_email / invalid_patient_phone (patientPhone = visit for another person); no intake = legacy (email_required)
internal/bot/{cancel,reschedule,my-appointments (modality, meetLink),confirm (reply + meet link),contact-status,pending,alert-failure}
internal/bot/{book,reschedule} slot_unavailable -> free-slots.botSlotTakenBody: message + alternatives (3 nearest free times)
internal/reminders/run      -> reminder-data (load + real deps) + reminder-run (batch) + reminder-state; 502 if all sends fail; body {dryRun}
internal/bot/{help,handoff,media}  help requests (HITL) and the reply to a file the bot cannot read
internal/whatsapp/send      -> every bot send goes through the messaging service (policy, kill switches, outbox)
internal/{tokens/report,triage,tenant-context,render-post-banner,whatsapp/sync}
internal/calendar/{availability,create-event}   internal/campaigns/alert-failure
```

## Key flows
```
book:    bot/book | POST /api/appointments -> createAppointment (appointments-service.ts)
           -> business-hours check -> calendar-sync.getBusyPeriods -> tx: appointment (+findOrCreatePet)
           -> google-calendar|microsoft-calendar event (externalProvider/externalEventId; Meet only for ONLINE, address as location for IN_PERSON,
              no attendee = no invite) -> meetUrl saved on the appointment
intake:  bot/context + bot/book -> patients.getKnownPatient (latest visit by patientKey) -> patient-intake.{missingIntake,mergePatient,resolveModality}
           (pure, tests/patient-intake.test.ts); age or birth year (optional, #247): lib/age-account.ts (pure: safeAgeOf, storedAgeFrom, carriedAge, ageDisplayOf, with today + zone as parameters), getKnownPatient takes the newest visit WITH age data; no email -> guestEmailFor(patientKey) login, appointment-calendar-text.buildCalendarText for the event
meet:    reminder-messages.withMeetingLink appends "Videollamada: <https link>" to the reminder, SI reply, owner confirmations and PATCH appointments/[id]
remind:  reminders/run -> reminder-data.loadReminderVisits -> reminder-run.runReminderBatch(deps) per visit (try/catch each)
           -> reminders.planReminder (pure) -> whatsapp.sendWhatsAppMessage -> ok: reminder-state.sentState + credits.recordMessageCharge
                                                                          -> fail: reminder-state.failedSendState (attempts, safe reason) -> 502 if none sent
release: reminder-actions.releaseVisit -> cancelAppointment -> delete calendar event -> cancel text (returns customerNotified)
panel:   createCore/editCore/reopenCore (appointment-admin-rules: parsePanelCreate/Edit, scheduleChecksFor, reopenPlanFor, calendarEffectOf)
           -> STAFF always checked (hours + conflicts); ADMIN skips only with override (appointments.overbook)
           -> refused time -> free-slots.nearestFreeSlots (wanted day first) -> {error, alternatives}; guest account per phone, never by email
delete:  DELETE [id] -> softDeleteAppointment: calendar delete first, then lockDay: deletedAt/deletedById + appointment_trail DELETED
restore: [id]/restore -> restoreAppointment: before start time only, free slot for every role, new event, reminder reset, trail RESTORED
confirm: PATCH status CONFIRMED -> reminder-actions.ownerConfirmationText (same text as the Confirmaciones tab)
greeting: PATCH tenants/reminders greetingTemplate -> reminder-template-rules kind "greeting" (business, owner, privacy link tags; validateKindTags)
texts:   PATCH tenants/reminders -> reminder-messages.{validateKnownTags,validateNoDeadlineTag,validateConfirmationTemplate}; renderTemplate fills tags
refresh: connected-apps.getAppToken -> oauth-refresh.isPermanentRefreshFailure -> delete connection only if permanent; else keep + 60 s cooldown, 8 s timeout
access:  every CRM request -> session.getSessionAccess / requireCrmSession -> account-state-data.readAccountAccess (row re-read)
           -> account-state.resolveAccountAccess (inactive or mustChangePassword = no user; change screen only)
team:    admin/users -> staff-users.ts rules -> staff-users-data (tx: lock tenants row FOR NO KEY UPDATE, count seats, then write)
           -> user-limits.ts (Start 1, Plus 2, Pro 3); temp-password.ts for owner-set passwords
password: password-change.ts (shared by owner card and auth/password-change) -> password-hash.ts (bcrypt 12); sign-in-check.ts for sign-in
import:  admin/import/events -> google-event-pages (every page) -> import-rows / event-title-parse (name + phone from the title)
           admin/import POST -> server re-reads each event -> appointment-import (same rule as the screen) -> createAppointment channel IMPORT
           -> links the existing event, never writes to Google (calendar-import-rule.ts), no message sent
           screen: useImportTable -> import-auto-tick (complete visits to come tick themselves, open page only, #219)
           a visit to come enters PENDING without reminderSentAt -> reminder-run (asks to confirm when the business asks for it), never released by the app (#219)
           Confirmaciones tab: apps/whatsapp/confirmations{,/[id]} -> confirmation-queue (awaiting confirmation + imported with no message)
agenda:  GET /api/appointments -> visits + external-calendar events -> agenda-calendar-rows (events are IN_CALENDAR | CANCELLED_IN_CALENDAR,
           never a visit status; counters count visits only, #210)
cancel:  apps/calendar/settings{,/preview} (ADMIN) -> calendar-cancel-mode + calendar-event-color (pure; Google ConnectedApp.metadata, no SQL)
           syncCalendarCreate -> calendarColorsFor -> createCalendarEvent({ colorId }); syncCalendarConfirmed -> googleColorIdFor(brand, exclusions)
           fetchExternalBusy + external-calendar + calendar/events -> calendar-cancel-data -> calendar-cancel-rule (pure):
           a cancelled visit's event, or one in the cancel color with no active visit, does not hold its hour (P12)
           cancel (panel, bot, release) -> calendar-cancel-sync -> calendar-cancel-sync-core: delete or paint per setting
           reopen -> reopenCore -> reopenEvent (undo the paint); reminders/run -> calendar-cancel-sweeper (locks)
move:    panel syncEditedEvent + bot rescheduleAppointment -> calendar-import-move-sync -> calendar-import-move (imported only):
           read the event first, write start/end only (primary, sendUpdates=none); agenda label importMismatch (plan v14)
media:   whatsapp/sync -> wa-media-data.noteMediaFromSync -> fetchMediaAtArrival (<= 3 MiB, 6 s) | reminders/run round (wa-media-purge)
           -> wa-media-ingest (admit by wa-media-rules, download by key via wa-media-origin, store via wa-media-storage)
webhook: reminders/run round -> wa-webhook-rev.decideWebhook per line -> /webhook/set + one restart (base64 off for a business that is on, #154)
chat:    api/chat -> credits.getCreditStatus -> ai/openrouter cascade -> ai/tools(toolsFor vertical) -> ai/execute-tool
credits: credits.recordTokenUsage -> AiTokenLedger; pause -> campaigns pausedByCredits; notifyTenantOwner
```

## Key files (lines)
```
lib/ai/execute-tool.ts 453   lib/credits.ts 370    lib/ai/tools.ts 333    lib/calendar-sync.ts 248
lib/auth.ts 230              lib/appointments-service.ts 399  lib/business-hours.ts 170   lib/connected-apps.ts 171
lib/panel-appointments-core.ts ~390 (no I/O)  lib/panel-appointments.ts ~130  lib/appointments-panel-service.ts ~160
lib/appointment-admin-rules.ts ~320 (pure)    lib/free-slots.ts ~95  lib/nearest-slots.ts 33  lib/visit-notes.ts 34
lib/ai/openrouter.ts 142     lib/bot.ts 148 (resolveBotTenant incl. serviceModes/addressText, normalizeCustomerPhone)
lib/patients.ts 165 (listPatients, getPatientTimeline, getKnownPatient)   lib/patient-intake.ts 98   lib/appointment-calendar-text.ts 43
lib/whatsapp.ts 118          lib/tenant.ts 75   lib/reminders.ts 63   lib/reminder-actions.ts 72
lib/reminder-run.ts 172       lib/reminder-data.ts 91   lib/reminder-state.ts 59   lib/reminder-badge.ts 21
lib/reminder-messages.ts 122  lib/oauth-refresh.ts 58
Team and access: tenant-host-guard.ts (+ -data), staff-users.ts, staff-users-data.ts, team-api.ts, user-limits.ts, temp-password.ts, account-state.ts, account-state-data.ts, password-change(-data).ts, password-hash.ts, sign-in-check.ts, permission-guard.ts (requireCrmSession)
Import (#189, #201, #219): calendar-import-rule.ts (pure), calendar-import-move.ts (pure + injected I/O), calendar-import-move-sync.ts, calendar-import-data.ts, appointment-import(-data).ts, import-access.ts, import-rows.ts, import-view.ts, import-range.ts, import-row-state.ts, import-fill.ts, import-phone.ts, import-auto-tick.ts (pure), confirmation-queue.ts (pure), event-title-parse.ts, google-event-pages.ts
Agenda (#210): agenda-calendar-rows.ts (pure), external-calendar.ts
Cancel setting (P12) and visits' color (§C): calendar-cancel-mode.ts (pure), calendar-event-color.ts (pure), calendar-cancel-rule.ts (pure), calendar-cancel-paint.ts (pure),
  calendar-cancel-data.ts, calendar-cancel-sync-core.ts (I/O injected), calendar-cancel-sync.ts, calendar-cancel-sweeper.ts
Visit's own color (plan color-de-cita): calendar-event-marks.ts (mark names), visit-own-color.ts (pure), visit-own-color-core.ts (I/O injected),
  visit-own-color-sync.ts; route api/appointments/[id]/calendar-color
  native visit vs its Google event (#245): native-calendar-mismatch.ts (one criterion), -marks.ts / -sync.ts (agenda warning), calendar-native-restore.ts (calendar-time route),
  calendar-native-recreate.ts / -sync.ts; route api/appointments/[id]/calendar-event
WhatsApp files (#182, #154): wa-media-rules.ts (pure), wa-media-data.ts, wa-media-ingest.ts, wa-media-origin.ts, wa-media-storage.ts, wa-media-purge.ts, wa-media-access.ts, wa-media-summary.ts, wa-webhook-rev.ts, wa-message-content.ts
Messaging: lib/messaging/ (evolution-adapter.ts is the only client of the connection; send policy, outbox, bot-send-response.ts)
Address (#206): address-point.ts (pure), google-maps-browser.ts
Also: patient-key, phone, location, pets, clinic-time, time-zones, greeting, confirmation-words, rate-limit, trial, stripe, conekta, cloudinary
```

## Rules
- Import Prisma from `@/lib/db` (not `@/lib/prisma`).
- tenantId from session JWT or resolveBotTenant; never from request body. Guard with `session?.user`, never `!session` alone.
- Every appointment query filters `deletedAt: null`. Visits that are not imported: `NOT_IMPORTED` (calendar-import-rule.ts), never `NOT: { bookingChannel: "IMPORT" }`.
- Validation: zod in src/lib/validations/index.ts.
- Team permission `users.manage` (permissions.ts) and capability `team` (capabilities.ts, all plans).
