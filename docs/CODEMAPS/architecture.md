<!-- Generated: 2026-12-06 (updated in place from 2026-11-10) | Files scanned: 471 src + middleware + schema | Token estimate: ~900 -->
# Architecture

Single Next.js 14 App Router app, multi-tenant by hostname. One Postgres (Supabase) via Prisma. No monorepo.

## Request flow
```
browser/n8n/Evolution
   |
src/middleware.ts (37 lines)  only gates /admin by role, from the token
   |   no x-tenant-slug or x-session-user header exists; the old root middleware.ts never ran and is gone
   |   the root-domain route block list is not active
   v
src/lib/tenant.ts resolveTenantSlug(host)  -> the business of a request (subdomain or customDomain)
   v
src/app/(public)  storefront      src/app/admin  CRM (ADMIN and STAFF, by permission)
src/app/(auth)    login           src/app/api    119 route handlers
   v
src/lib/*  (always filters by tenantId from JWT, never from input)
   v
db.ts (Prisma singleton) -> Postgres
```

## Boundaries
- Tenant = subdomain slug or customDomain. Root domain = marketing only.
- Auth: NextAuth v4 JWT carries id, role, tenantId (src/lib/auth.ts).
- Account state: the user row is re-read on every authenticated request (account-state-data.ts, rules in account-state.ts). An inactive user, or one on a temporary password, gets a session with no `user`. middleware.ts stays token-only. The session is also compared with the host (tenant-host-guard.ts, #146): a session on another business's host gets an empty session; `/admin` redirects to its own business.
- Internal API (`/api/internal/*`): header `x-internal-key` = INTERNAL_API_KEY; callers are n8n workflows.
- Public-with-limit: `/api/places/*` (40 req/min/IP, src/lib/rate-limit.ts, in-memory).

## Subsystems
```
Storefront   products, cart (zustand), checkout (Conekta/PayPal), booking (BookingFlow)
CRM          dashboard, citas, productos, pedidos, whatsapp, social-campaign, apps, negocio
Team         owner manages staff users: /admin/equipo, /api/admin/users; seats per plan (Start 1, Plus 2, Pro 3)
Newy AI      /api/chat -> openrouter cascade -> tools.ts -> execute-tool.ts (Prisma)
WhatsApp bot Evolution -> n8n agent -> /api/internal/bot/* (book, cancel, reschedule, help, handoff, media...)
WA files     whatsapp/sync notes a file -> wa-media-ingest fetches it by message key -> private store 30 days -> panel by signed link
             (#182; on for every business, #213; kept only when the store is configured; the webhook never carries the file, #154)
Import       /admin/citas/importar -> /api/admin/import/* -> Google Calendar (read only) -> visits with channel IMPORT (#201, #189)
Reminders    n8n cron 15min -> /api/internal/reminders/run (no LLM; 502 if every send failed; failures kept on the visit, badge in /admin/citas)
Campaigns    n8n -> /api/campaigns/social/due|context -> Meta Graph -> webhook ledger
Billing      Stripe subscription + AI credit top-ups; AiTokenLedger per month
```

## Cross-cutting
- i18n: src/i18n/{es,en,types}.ts, useTranslation(); no hardcoded UI text.
- Vertical profile: src/lib/vertical-profile.ts is the single source for per-giro behavior.
- Times: a patient's time is the business's wall-clock time (Tenant.timeZone): clinicDateTime / clinicTimeOf in clinic-time.ts; never a Z suffix or a fixed offset (tests/time-zone-guard.test.ts).
- Cloudinary root folder: newaigent/<tenantId>/<type>.
- Tests: pure logic in tests/*.test.ts (node:test via tsx); I/O is injected (see reminder-run.ts). No coverage tool or CI step yet.
- OAuth connections: getAppToken deletes a connection only on a permanent refresh error; temporary errors keep it (lib/oauth-refresh.ts).
