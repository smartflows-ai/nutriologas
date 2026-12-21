<!-- Generated: 2026-12-06 (updated in place from 2026-11-14) | Files scanned: prisma/schema.prisma (911 lines) + prisma/sql (up to 36) | Token estimate: ~1300 -->
# Data (Prisma, PostgreSQL)

Every table carries tenantId. No Prisma migration history. Schema changes are manual SQL in `prisma/sql/<change>/{up,down}.sql` (verified on a local copy, backup first, DB before code).
`npm run db:push` is NOT used against the real DB: it would drop `whatsapp_bot_memory` (n8n bot memory; declared as `WhatsappBotMemory` only so a diff stays empty: never remove the model or add columns to it).

## Models
```
Tenant ─┬ ThemeConfig (1:1)
        ├ User ──< Account, Session; VerificationToken      @@unique(tenantId,email)  isActive, mustChangePassword, sessionVersion
        ├ ConnectedApp (GOOGLE|MICROSOFT|FACEBOOK|WHATSAPP) @@unique(tenantId,provider)
        ├ WhatsAppChat (botEnabled,botPausedReason, help state) ──< WhatsAppMessage   @@unique(tenantId,remoteJid)
        ├ WhatsAppMedia (one row per tenantId+keyId; status, destroyAfter = receivedAt + 30 days) ──< WhatsAppMediaTrail (hide/restore: who, role, when)
        ├ WhatsAppOutbox (every send, with its purpose and state)      PlatformFlag (global kill switch)
        ├ PatientProfile (1:1 User, triage)
        ├ Product (itemType, durationMinutes, requiresBooking, capacity, deletedAt) @@unique(tenantId,slug)
        ├ Order ──< OrderItem >── Product        status PENDING|PAID|SHIPPED|DELIVERED|CANCELLED
        ├ Review, FAQ, CarouselImage
        ├ SocialCampaign ──< SocialPost          frequency, pausedByCredits, selectedImageUrl
        ├ Subscription (STARTER|PRO|ENTERPRISE; trialEndsAt)
        ├ AiTokenLedger  @@unique(tenantId,periodStart)  total/realProvider/netMargin, reminderCount
        ├ Appointment ──> User?, Product, Pet?  status PENDING|CONFIRMED|COMPLETED|CANCELLED|NO_SHOW
        ├ Pet  @@unique(tenantId,patientKey,nameKey)
        ├ AppointmentNote (history by patientKey, appointmentId)
        └ AppointmentTrail (appointment_trail: DELETED|RESTORED, userId, role, at)
```

## Enums
BusinessVertical (ECOMMERCE HEALTH VETERINARY TOURISM SERVICES PET_CARE TRAVEL GENERAL) · UserRole · AppProvider · ItemType · OrderStatus · PaymentMethod · CampaignFrequency · SocialPlatform · PlanId · SubscriptionStatus · AppointmentStatus · AppointmentModality (IN_PERSON ONLINE) · ServiceModes (IN_PERSON ONLINE BOTH) · AppointmentTrailAction (DELETED RESTORED) · PriceMode · WhatsAppMediaKind · WhatsAppMediaStatus (RECEIVED PENDING STORED TOO_LARGE SIZE_UNKNOWN CONTACT_LIMIT TENANT_LIMIT PLATFORM_LIMIT VIEW_ONCE FAILED DESTROYED) · WhatsAppMediaTrailAction

## Appointment
Fields: appointmentDate, durationMinutes, notes, internalNotes, customerName/Phone/Email, patientKey (52+10 digits), petId, externalProvider+externalEventId, reminderSentAt, customerConfirmedAt, autoReleasedAt, confirmationRequestedAt, confirmationDeadlineAt, timeSetAt (the last three: prisma/sql/40-confirmation-facts, not applied to production yet).
bookingChannel (String?): WHATSAPP | WEB | PANEL | IMPORT, null in older visits. An IMPORT visit is a copy of a calendar event of the business: the app never creates that event (calendar-import-rule.ts, #189); cancel deletes or paints it per setting (P12) and a move writes only its time (calendar-import-move.ts, plan v14).
Failed sends: reminderAttempts (Int, default 0), reminderLastError (safe text, never sent to the browser), reminderLastAttemptAt. Cleared by a good send or a reschedule (reminder-state.ts). Added by prisma/sql/16-reminder-attempts.
Patient intake (prisma/sql/21-patient-intake, applied 2026-11-06): customerAge (Int?, CHECK 0..120, copied forward from the latest visit), modality (AppointmentModality?, null in older visits), meetUrl (Meet link of an online visit). customerEmail is optional; a patient without email logs in as `<patientKey>@wa.guest.local`.
Age or year of birth (prisma/sql/45-birth-year, #247, applied to the real database on 2026-12-21): customerBirthYear (Int?) and customerAgeStatedOn (Timestamp?), both nullable; the age is counted each time from them (src/lib/age-account.ts). Proved on the local mirror (diff before, after up, after down).
Recommended by (prisma/sql/22-referred-by, applied 2026-11-06): referredByKey (patientKey of who booked the visit for someone else), referredByName (their name then); index (tenantId, referredByKey). Null for visits booked for oneself.
A "known patient" = a number with an earlier appointment (latest visit by patientKey); there is no patients table.
Soft delete (prisma/sql/27-appointment-soft-delete, ticket #103, applied to production, confirmed 2026-11-18): deletedAt, deletedById (-> User, relation AppointmentDeletedBy; the customer relation is AppointmentCustomer). Every read filters deletedAt: null (tests/appointments-soft-delete-guard.test.ts); never erased by the app. down.sql refuses while deleted visits or trail rows exist.
Legacy: googleEventId, remindersSent.
Indexes: (tenantId), (tenantId,deletedAt), (tenantId,appointmentDate), (tenantId,patientKey), (tenantId,petId), unique (tenantId,meetShortCode).

## User access (prisma/sql/23-user-access, ticket #22, applied to production, confirmed 2026-11-18)
isActive (default true): false blocks sign-in and ends an open session on its next request. mustChangePassword (default false): true after the owner creates a user or resets a password; only the change screen works. sessionVersion (default 0): goes up on an owner reset, a deactivation and a /recuperar reset; a session only works for the version it was issued for.
Both are read on every session check (account-state-data.ts). Additive: apply the up.sql before deploying the code that reads them.

## Tenant config groups
- Bot greeting: greetingTemplate (null = default text; tags business, owner, privacy link; sql 41, src/lib/greeting.ts)
- Identity: slug, customDomain, logoUrl, whatsappNumber, businessInfo, ownerName, address (text as customers read it) and placeId/lat/lng (the map point, kept apart since #206)
- Time: timeZone (IANA, default America/Mexico_City), timeZoneSource (#111)
- Flags: vertical, isBookingEnabled, isAssistantEnabled, isTriageEnabled, serviceModes (default IN_PERSON; BOTH = bot and web ask each visit)
- Hours: businessHours (JSON blocks per day)
- Reminders: remindersEnabled, reminderLeadMinutes, confirmationRequired, confirmationDeadlineMinutes, templates, messageLanguage
- Credits: aiCreditLimitUsd, botFailureAlertedAt

## Pending
- Schema and DB in sync (read-only diff empty on 2026-11-10, with `whatsapp_bot_memory` declared). Applied since: 30 to 36 (see docs/STATUS.md, "Schema changes applied").
- `.env` and production share one DB. A local copy is used to prove `up.sql` / `down.sql`; periodic backups and prisma migrate adoption are separate tasks.
- Row Level Security is ON for every table of `public` in the real database (read in the catalog on 2026-11-25: no policies, no `FORCE`; the app uses the owner role, which bypasses it). Isolation between businesses is still app-level only. A new table must enable it in its `up.sql`.
- No table changed for #189, #198, #201, #206, #207 or #210.
