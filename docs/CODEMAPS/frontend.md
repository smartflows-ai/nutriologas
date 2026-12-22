<!-- Generated: 2026-12-06 (updated in place from 2026-11-14) | Files scanned: 39 pages + 93 components | Token estimate: ~1350 -->
# Frontend

## Page tree (src/app)
```
(public)  /  productos  producto/[slug]  agendar/[slug]  carrito  checkout  mis-pedidos
          pedido/[id]  mis-citas  terminos|terms  privacidad|privacy
(auth)    login  recuperar  cambiar-contrasena (forced change, owner-set password)   registro answers 404 (customer sign-up closed, #151)
admin     dashboard  citas  citas/importar (import from the calendar, #201)  historial[/key]  productos  pedidos[/id]  carrusel  apariencia
          calendario(->citas)  reviews  asistente  faq  social-campaign[/setup]  whatsapp
          apps  negocio  pacientes(triage flag)  suscripcion  equipo (staff users)
root      layout.tsx  not-found.tsx  globals.css
```

## Components (src/components)
```
shop/       Navbar ProductCard ProductGallery ProductSort HeroCarousel AddToCartButton
            BookingFlow (pet fields for VETERINARY|PET_CARE) ConektaCheckout
            CustomerAppointmentsList ReviewForm ReviewSection WhatsAppButton SessionProviderWrapper
admin/      AdminSidebar (serviceFirst label, integration filtering) CreditsBadge CreditsDrawer(portal)
            TrialBanner TrialExpiredGate ReminderTimingBlock (in MessagesTab) ReminderMessagesCard (deadline-time button only in the confirmation field)
            PendingConfirmations VisitNoteDialog ImageCropperModal FormPanel Pagination ConfirmModal
            SessionWatch (admin layout; on each section change fetches /api/auth/session and redirects when access is locked)
            team/       TeamManager TeamUserRow NewTeamUserForm TempPasswordDialog useTeam (data hook)
            import/     ImportScreen ImportRows ImportFilters ImportRangePicker EventColor useImportTable touch.ts (touch by pointer, #207)
            whatsapp/media/  MediaBubble MediaImage MediaDocument MediaNotice useMediaUrl useAppliedSrc media-view.ts (chat files, #182)
            whatsapp/  ChatMarkers (day label, unread line, unread badge) useChatRead (mark read on a visible page) useNewMessageSound SoundToggle (new-message sound, §D)
                       WhatsAppHeader ChatList ChatRow ChatHeader ChatBubble MessageList Composer HelpBanner HelpRowBadge OptOutBand ChatDialogs QuoteBox ReactionPicker ReactionPills look.ts (the chats screen, split from the page in #250) media/VoiceNote
            WhatsAppRiskCard WhatsAppPauseBanner ConnectCalendarButton StaffNoSections
auth/       ChangePasswordForm (used by cambiar-contrasena)
crm/        SalesChart AppointmentsChart ProductsChart RatingsChart CampaignMetrics CalendarView DashboardFilters
chat/       ChatAssistant AssistantThinkingIndicator
marketing/  landing sections + OnboardingModal (signup) SignInModal DemoModal
shared/     AddressSearch (Google Places via /api/places/*; `separatePoint` in Negocio keeps text and map point apart, #206)
            MapPointPicker (map with a pin; loads only with NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY)
ui/         FilterChip (filter pill, text on primary via --on-primary)  RadioOption (flat radio row, 44px tap area on phones)
legal/      LegalPageLayout  order/ DownloadTicketButton PrintButton
```

## State and data
- /admin/citas opens on today (clinic date, `clinicDateKeyOf`); rows Fecha (date chips) and Estado (status chips) + search; KPI cards and status counts follow the chosen day (API `counts`); modality badge, age and Meet link per visit. `scrollbar-slim` (globals.css) for scrolling chip rows.
- /admin/citas shows the "reminder not delivered" badge via `lib/reminder-badge.ts` (active visit, failed attempts, no reminderSentAt, future date); text in t.agenda.*, neutral style, no technical reason.
- /admin/citas (ticket #103): `components/admin/appointments/` = AppointmentCard (one visit; Editar/Eliminar, Recuperar in "Eliminadas"), AppointmentFormPanel + useAppointmentForm (Nueva cita / Editar cita in FormPanel), SlotGrid + AlternativesPicker (free times; nearest ones on a refused time). Buttons gated by useCan (appointments.book|reschedule|delete|overbook); "Eliminadas" status chip; ConfirmModal for delete; toast warning when calendarSynced is false. Mini calendar sticky only on lg.
- /admin/citas (ticket #210): a calendar event that was never imported reads "En tu calendario" / "Cancelado en tu calendario" (neutral label, no actions) and has its own chip; TOTAL and the status chips count visits only (`lib/agenda-calendar-rows.ts`).
- /admin/citas/importar (tickets #201, #207): rows from the Google Calendar, pages of 20, a summary before saving, a warning on leaving with unsaved changes; shown only with bookings on and Google connected. `?day&event` (#225) opens on one event's row (`lib/import-focus.ts`).
- /admin/citas calendar view (tickets #225, #226): `components/admin/appointments/calendar/` = AgendaCalendar (FullCalendar, loaded with next/dynamic), useAgendaRange (range read, refresh every minute, paused while a panel or a drag is open), CalendarEventBlock, CalendarLegend, VisitSheet (the panel frame) with VisitDetail (a visit read top to bottom; buttons from `lib/visit-actions.ts`, pieces shared with the list in `appointments/VisitParts.tsx`, time line `lib/visit-when.ts`), SlotPickCard (tapped spot), DragConfirm (question after a drag or a stretch; also "Usar la hora de tu calendario"), AgendaViewSwitch. `components/admin/appointments/VisitColorPicker.tsx` = the panel's "Color" row and `OwnColorDot.tsx` the dot (plan color-de-cita; server `api/appointments/[id]/calendar-color`, rules `lib/visit-own-color.ts`). `components/admin/appointments/CancelVisitConfirm.tsx` = "¿Cancelar la cita?" for the list and the panel (`cancelNotice` from `lib/agenda-drag-notices.ts`). `components/admin/appointments/MismatchFix.tsx` = the two fixes of an event marked "No coincide con la cita" (`lib/import-mismatch.ts`; server: `api/appointments/[id]/calendar-time`, `lib/calendar-time-restore.ts`); the same two fixes for a visit made in the app (`lib/native-mismatch-fix.ts`, #245) and `RecreateEvent.tsx` = "Crear el evento de nuevo" (server: `api/appointments/[id]/calendar-event`, `lib/calendar-native-recreate.ts`). Pure rules in `lib/agenda-*.ts`, `lib/visit-length.ts`, `lib/calendar-all-day.ts`.
- /admin/whatsapp: a chat message with a stored file shows it through a signed link that renews without interrupting playback; only for a business that is on.
- /admin/equipo: sidebar entry "Equipo" (AdminSidebar); TeamManager with data from useTeam, dialog TempPasswordDialog for temporary passwords.
- Cart: zustand store `src/store/cart.ts`. Toasts: `hooks/useToast.ts` (sonner).
- Server components read the tenant with `resolveTenantSlug` (`lib/tenant.ts`); no `x-tenant-slug` header exists. Session via `lib/session.ts`.
- Client data: fetch to /api/*; forms use react-hook-form + zod.
- Theme: ThemeConfig -> CSS vars (--color-primary/secondary/accent, --on-primary, --font-family-base) via theme-vars.ts + ThemeProvider. Text on a `bg-primary` fill: `text-[color:var(--on-primary)]`, never `text-white`.
  Portaled components must set fontFamily var explicitly.
- i18n: `useTranslation()` from `@/i18n`; strings under `t.crm.*`.

## Style rules
- Flat minimal style (see .claude/skills/minimal-ui). No emojis; icons from lucide-react.
- Use tenant theme tokens, never hardcoded colors (marketing/ is exempt).
- Per-giro UI from `vertical-profile.ts` and `bookable.ts`, not by name checks.
