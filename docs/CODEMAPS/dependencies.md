<!-- Generated: 2026-12-06 (updated in place from 2026-11-10) | Files scanned: package.json + src/lib integrations + .claude/commands | Token estimate: ~850 -->
# Dependencies

## External services
```
PostgreSQL (Supabase)   DATABASE_URL (6543 pooler), DIRECT_DATABASE_URL (5432)   lib/db.ts, Prisma 7 + adapter-pg
OpenRouter              OPENROUTER_API_KEY/MODELS cascade (free first, paid last)  lib/ai/openrouter.ts
Stripe                  subscriptions, AI credit recharge, webhook                  lib/stripe.ts, api/billing, api/credits
Conekta / PayPal        checkout                                                    lib/conekta.ts, api/checkout, webhooks/conekta
Cloudinary              uploads, banners  newaigent/<tenantId>/...                  lib/cloudinary*.ts, api/upload
Google Calendar         OAuth + events on the PRIMARY calendar; token refresh policy in lib/oauth-refresh.ts   lib/google-calendar.ts, lib/connected-apps.ts
Microsoft Graph         Outlook events (Calendars.ReadWrite)                        lib/microsoft-calendar.ts
Meta Graph (FB/IG)      campaigns publishing via n8n                                api/apps/oauth/facebook
Evolution API           WhatsApp send/receive, QR                                   lib/messaging/evolution-adapter.ts (the only client), lib/whatsapp.ts, lib/whatsapp-qr.ts, lib/whatsapp-disconnect*.ts (row kept on disconnect: lib/whatsapp-line-keep.ts)
Google Places (new)     address search, server only GOOGLE_MAPS_API_KEY             api/places/*
Google Maps JavaScript  map with a pin in Negocio; browser key NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY (never the server key)   lib/google-maps-browser.ts, components/shared/MapPointPicker.tsx
Private file store      S3 protocol, five WA_MEDIA_STORE_* variables, key limited to the store; WhatsApp chat files for 30 days   lib/wa-media-storage.ts (the only door)
n8n                     bot agent, reminders cron, social campaigns (calls /api/internal)
n8n REST API            N8N_API_URL (/api/v1) + N8N_API_KEY; read-only, only the /n8n command uses it (.claude/commands/n8n.md)
Upstash Redis           env declared; no src usage found (rate-limit.ts is in-memory)
```

## Key npm packages
next 14.2.29 · react 18.3 · next-auth 4.24 · @prisma/client 7.5 · @aws-sdk/client-s3 and @aws-sdk/s3-request-presigner 3.1166.0 (exact, for the private store) · bcryptjs 3 (CRM passwords, lib/password-hash.ts) · stripe 22 · zod 3 · react-hook-form · zustand 5 · tailwindcss 3.4 · recharts · @fullcalendar/* · lucide-react · sonner · date-fns 4 · cloudinary · next-cloudinary · embla-carousel · react-easy-crop · react-markdown

## Scripts
dev, build, start (standalone), lint, db:{push,generate,seed,studio}. No test script in package.json: tests run with `npx tsx --test tests/*.test.ts` (tsx 4, node:test). tsx does not load .env: use `--env-file=.env`.
Tooling dirs: scripts/ (3 files), n8n/scripts/, n8n/docs/, prisma/sql/ (manual migrations), tests/ (tests), local-utils/ (operator scripts, untracked), .claude/commands/ (n8n).
Build and dev server share `.next`: do not build while dev runs. PostgreSQL 17 on Supabase: pg_dump must be 17 or newer.

## Docs
CLAUDE.md (source of truth, includes ECC Workflow section) · spec.md · n8n/docs/*.md · docs/DECISIONS-LEDGER.md · docs/CHANGELOG.md
