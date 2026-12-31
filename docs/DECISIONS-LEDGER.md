# Decision & Lessons Ledger

> Append-only. One entry per meaningful decision or lesson learned.  
> Format: `## YYYY-MM-DD — <Agent> — <Title>`

---

## 2026-12-31 — Claude — Request to confirm and reminder are two messages; several visits are asked about

- Trigger (owner): businesses ask to confirm first, with their own time, and remind later; a "yes" or the panel could confirm the wrong visit of a patient with many.
- Decision (owner): two messages for every business, split by themselves; hours or days; with the release off the unconfirmed visit is reminded too; the button's request carries the customizable release notice only when the release is on, and then it releases; with two or more visits the assistant asks which one.
- Lessons: `reminderSentAt` had to stop meaning "the message went out" for the request, so going back needs `before-revert.sql`; "we wrote something else since asking" had to count our own reminder; a question about two visits on the same day needs each time next to its date, or the numbers can point at the wrong visit.

---

## 2026-12-21 — Claude — Age is optional; a birth year may replace it; the age advances by itself (#247)

- Trigger (owner): asking the exact age on a first booking put people off; the age stored on a visit also stayed old forever.
- Decision (owner): store the birth year and count the age each time with the business's today; someone who turns 18 this year counts as a minor until 1 January; the age or year is optional in every business, also with no minors rule; with a minors rule and no data the visit is booked and the business's general rule is told (bot reply, web confirmation, reminder, confirmation); the bot and the web ask once, as optional; a stated age is dated so it advances too; the privacy notice names "edad o año de nacimiento (opcional)" (text approved by the owner, 2026-12-21).
- Arch's conditions: the bot never does the arithmetic (the year travels in `customerBirthYear`; a 4-digit value in the age field is a year, 1 to 3 digits in the year field are an age, the year field wins); a visit with no data never erases what the patient already said (`getKnownPatient` takes the newest visit that has data); one `now` per request; `up.sql` carries `SET LOCAL lock_timeout`; vet help line says it is the person's age, not the pet's.
- Cost: two nullable columns and one module (`src/lib/age-account.ts`); the old n8n script keeps working but a patient registered with a year reads `patient.age` null until the script changes.

---

## 2026-12-20 — Claude — A visit can have its own color, in the app and in Google

- Trigger (owner): paint a visit in a color that shows both in the app and in Google Calendar.
- Decision (owner): chosen on both sides (the panel paints Google; a color painted in Google shows in the app). The own color wins over confirm; cancel still paints the cancel color (it frees the hour) and reopen brings the own color back. Inside #225.
- Decision (owner, P4): the panel never offers the cancel color or the confirmed color. (P5): a switch "Respetar los colores que pongo a mano en Google", per business, off by default: off, confirm, cancel and reopen do exactly what they did for a color painted by hand; a panel color is respected always.
- Decision (owner, P1–P3 with arch): only visits with a Google event (no column, no SQL); painting an imported event from the panel is allowed (the one exception to "never painted"); "Sin color propio" goes back to the visits' color, to the confirmed color on a confirmed visit, and on an imported event to the color it had before.
- Arch's conditions: marks, never the value alone, decide what is ours (`naOwnColor`, `naRestColor`, `naColorOriginal`); the cancel color is never own; a panel paint clears our old confirmed mark; a rebuilt event carries the own color; the color is read before linked events are hidden, primary calendar only; the route reads the event first and creates nothing when it is gone.

---

## 2026-12-20 — Claude — The calendar's visit panel reads top to bottom; "Cancelar" asks first

- Trigger (owner): the calendar's detail panel reused the list's wide card in a narrow column (an empty date column, the buttons crowded in a corner). The list keeps its card.
- Decision (owner, via /impeccable layout): status, service and the whole time range on one line at the top (no date tile; "Todo el día" for an all-day event, never an hour); then the labels, the ones that ask for attention with their explanation, the patient, the notes; "Cancelar" and "Eliminar" apart; the main buttons at the panel's foot.
- Decision (owner, through arch): "Cancelar" asks "¿Cancelar la cita?" first, in the list and in the panel (patient, service, day and time; "Sí, cancelar" and "No, regresar"; the WhatsApp line only when the cancellation notice would be tried). The other status buttons and "Eliminar" keep their behavior.
- Arch's conditions: one pure rule for which buttons exist (`lib/visit-actions.ts`) read by the list and the panel, with the panel's levels (before the hour Confirmar and Pedir confirmación lead; once it has come, Atendida and No vino); the foot never covers the content and follows it on a short screen, with the safe-area inset; no transform or filter above MismatchFix's questions; Escape closes only the top question; the WhatsApp line comes from the server with the rule of `notifyCancelledFromPanel`; the ten old card tests now demand the same of the shared pieces in both places.

---

## 2026-12-20 — Claude — Moving a visit asks whether to tell the patient by WhatsApp

- Decision (owner): a checkbox "Avisar al paciente por WhatsApp", checked on open, everywhere a visit is moved from the panel (drag question, "Usar la hora de tu calendario", "Editar" when the day or time changes). Shown only where the notice would be tried (phone, the business's "moved" switch on, no opt-out).
- Arch's conditions: only the boolean `notifyPatient: false` skips the notice (missing or any other value tells, as before); it is not an edit key; the choice survives a refusal, an override and a picked free time; a length-only change sends nothing; unchecking never touches the reminders, and the screen says "Los recordatorios de la cita siguen igual" because a moved visit inside the reminder window can still get its reminder.

---

## 2026-12-20 — Claude — "No coincide con la cita" gets two fixes; the person chooses which time stays

- Trigger (owner): an imported event moved in Google (1:00 → 1:15) showed "No coincide con la cita" with no way to fix it from the app; the reload button only reads again, and the event card has no "Editar" (the visit's own card does).
- Decision (owner): two buttons on the mismatched event, inside #225. "Usar la hora de tu calendario" moves the visit to the event's time through the drag question; "Regresar tu calendario a la hora de la cita" puts the event back. The label no longer says the app's time is the right one.
- Arch's conditions: send the start and the length each only when it changed; use the event's real end, not its rounded length; no other free times in that question; the new route checks permission, usage, tenant, `deletedAt`, Google import, an editable status and a future start, and takes the time from the database; no fix on an all-day event; docs updated.
- Revises 2026-12-19 in one case only: "never written over a change made in Google" now has an exception, when the person asks for it with the button. A normal move is unchanged.

---

## 2026-12-20 — Claude — #225 calendar view: drag and stretch follow "Editar", and a new length keeps the confirmation

- Decisions (owner): Semana on a computer, Día on a phone; cancelled visits faint and struck through; the numbers count what is visible; Mes shows only its month; a tapped spot is marked and confirmed in a card before "Nueva cita"; an importable event gets a button to its row in the import.
- Decisions (arch): a move sends only the start, a stretch only the length; the question promises WhatsApp only on a move the server would try, and the calendar's email to the guest whenever the visit's own event has one (Google `sendUpdates=all` is kept); a duration-only change keeps the confirmation and the reminder; limits on the length and the same day; past rules as "Editar"; no undo; the refresh waits while dragging.
- Implementation: `resetsConfirmation` in `updateVisit` keeps main's rule (a new start, or a new length with another service, resets; another service with the same length keeps) and adds one exception: a new length alone keeps. The same-day rule applies only to a stretch. The notice facts are computed on the server per row (`dragNotices`), never guessed by the browser.
- Arch review: whatever may send WhatsApp is said before; a refused stretch that offers other times shows the WhatsApp line, and a new start of a confirmed visit says it goes back to "Agendada".
- Lesson: FullCalendar compares most options by identity; an inline object or handler re-sent during a drag (after a refresh) silently lost the drop. Every option is now created once, with a wiring test.

---

## 2026-12-19 — Claude — Moving an imported visit moves its Google event (revises 2026-11-28 for moves)

- Decision (owner, via arch, after a real case): when the bot or the panel moves an imported visit, its Google event follows, only its time, on the primary calendar, with `sendUpdates=none` (the guests are the business's, as for cancel in P12). Reverses "no quiero que google calendar se toque" (28-nov) for moves only; create stays forbidden and restore at another time still does not touch Google.
- The event is read first and written only when it is at the time before the move or untouched in Google since the import (arch's review: the time-before test alone would refuse every visit already out of step; the `updated` test alone would refuse the second move). Otherwise it was changed in Google and is never written over.
- Owner's answers: Q28 the agenda labels an event left at another time "No coincide con la cita"; Q29 an event gone in Google clears the link, as on reopen.
- Lesson: the drift mark (`importDrift`) was computed but never shown, and it only sees changes made in Google; a failed app-side move needed its own label.
- The two real out-of-step visits are not touched by code: their fix is the clinic's or the owner's.

---

## 2026-12-17 — Claude — Release and panel notices as separate business switches

- Decision (owner): confirming and releasing are separate choices; each panel notice can be turned off. Added to the open PR and to SQL 42 (not applied to production yet), all defaulting to today's behavior.
- The release off reuses the soft request (no deadline), as "Pedir confirmación" and imported visits already do, so no new message was invented.
- The bot's reply to the patient's own "sí" has no switch: n8n sends whatever `bot/confirm` returns, and an empty reply would be sent as an empty message. Turning it off needs an n8n change; left out on purpose.
- Lesson: a notice dimmed with its own switch inside made the switch unreadable; only the message is dimmed now.


## 2026-12-08 — Claude — #219: imported visits enter waiting for confirmation, and complete rows tick themselves

Decisions of the owner (2026-12-08, recorded in ticket #219): D1 a visit to come that is imported enters waiting for confirmation, its reminder asks to confirm, and the app never cancels it by itself; D2 one imported after its reminder moment gets no message and waits until the team confirms it; D3 a complete row ticks itself, an untick by hand holds until that row is edited; D4 visits already imported stay as they are; D5 the "ready" circle becomes a check; D6 the imported visit's request is soft (no deadline, no warning, never the business's confirmation text); D7 "waiting for confirmation" applies to every business, also the ones that do not ask to confirm; D8 the automatic tick is for visits to come only; D9 new texts do not write the confirming word in capitals; D10 only the rows of the page the person has open tick themselves: rows ticked on earlier pages stay ticked, and a row of a page nobody opened never enters (name and phone come from the event title and can be read wrong, so a wrong phone would get a real reminder).

Decisions of arch (2026-12-08): `reminderSentAt` means "a message went out", so a visit to come is never marked at import, and the reminder job sends nothing to one imported after its reminder moment. "Liberar ahora" for an imported visit only when it got a message and the business asks to confirm today; the server refuses it otherwise. A moved imported visit follows the same rules as a moved bot visit. "Late" is measured with today's lead time (known limit, accepted: raising it later turns an imported visit into "no message sent", which the team sees in Confirmations).

Implementation choices (fullstack): the late rule (`isImportedLate`) and the Confirmations rows (`queueEntry`, `src/lib/confirmation-queue.ts`) are pure functions; the automatic tick is `src/lib/import-auto-tick.ts`. The bot's confirm route is not touched: it already requires `reminderSentAt`, so a loose "sí" does not confirm an imported visit that got no message. The summary line is written to be true whether or not the business asks to confirm (D7).

Consequences: no database change and no bot change; undone by reverting the PR. Known difference: the copilot's confirmation count (`get_confirmation_status`) does not include imported visits with no message.

---

## 2026-12-07 — Claude — #177: minors when booking, one rule for every door

Decisions of the owner (24-nov, 6-dic and 7-dic, recorded in ticket #177): three values, "Sí" by default; 18 fixed for every business; a registered patient without age is asked it under a policy; the companion is asked with first name and surname on every visit, never the WhatsApp profile name; "No" in the bot hands the chat to a person, on the web shows a message; the panel and the import warn and never block a minor, but a companion they would keep must be a name, with no exception for family words (8-dic); a visit without age is labelled and, under "Sí, acompañados", the reminder carries a general line.

Implementation choices (fullstack): the rule is one pure function (`decideMinors`) used by the bot, the web and the screens, so the doors cannot drift. The age that counts is the one sent, else the stored one. The companion is stored only when the policy needs it (a minor under `WITH_COMPANION`); a panel edit recomputes it only when the age or the companion changes. The new help reason is server-only, like `booking_limit`, so the agent cannot raise it and a second request does not tell the team twice.

Consequences: database first (`38-minors-policy`), then the owner pastes the bot change, then the code. Not closed on purpose: an age typed falsely, and a minor booked from the panel or the import without a companion (they warn only).

---

## 2026-12-06 — Claude — WhatsApp files must be on for every business (#154), and three tickets closed or paused

Decisions of the owner (2026-12-06):
- The files feature (#182) and the webhook without the file (#154) must be on for every business, not for a list. Done in #213: the code no longer has a list.
- #199 closed without a change: the clinic's line is disconnected until its history is imported. The cause of the delay was never confirmed, so it is opened again if the delay comes back.
- #190 closed without a change: calendar colors already tell events apart and each business decides what a color means. The app sets no color.
- #200 (short bot replies) is paused for this round.

Why (the list): the read of the workflow's executions on 2026-12-06 showed the goal of #154 met only for the two businesses on the list; a business outside it sent a document on 2026-12-05 and the workflow stored it. A new business would stay off until someone edits a server variable and redeploys, which the owner had already ruled out for the import screen on 2026-11-30.

Consequences: when the list goes, every connected line is restarted once by the 15-minute round (a few seconds, no QR). The privacy text about keeping files 30 days and the production test cases of #182 are still open and now matter for every business.

## 2026-12-03 — Claude — A calendar event that nobody imported is not a visit (#210)

Decisions of the owner (2026-12-03): an event of the connected calendar gets its own chip, "En tu calendario"; an event the calendar cancelled shows a label and does not count in Canceladas; the `TOTAL` card counts visits of the app only; it ships for every business, with a note to the clinic because its counters go down.

Why: before, every calendar event showed as "Confirmada" or "Completada" by its hour, so a business with a full calendar and no visits in the app read as a business with visits.

Consequences: the two new statuses are never stored; importing the event makes it a visit with its real status. "Cancelado en tu calendario" can only come from Outlook, which has no test account. The home panel's "Citas de hoy" was not changed.

## 2026-12-03 — Claude — The bot lists the visits in the same turn; the fresh data from the app comes later

Decision of the owner (2026-12-03, "the line now, the app later"): the chat workflow got a prompt rule that makes the agent call the visits tool in the turn the person asks, even when the chat memory holds an older answer. The second part, `bot/context` returning the number's next visits on every turn, is a later ticket.

Why: a person asked for their visits, got "you have none", a visit was imported for them, and the bot repeated "you have none" from the chat memory. The age left empty by the import was checked in three layers and was not the cause, so the age stays optional in the import screen.

Consequences: seen in one real execution after the owner pasted the rule (live version `0f213d5e`). The immediate follow-up question was not tested. The rule depends on the model following the prompt; the second part removes that dependence.

## 2026-11-30 — Claude — The import screen has no server switch

Decision of the owner (2026-11-30): "Importar desde tu calendario" is on for every business with bookings and Google Calendar connected. The variable `IMPORT_ENABLED_TENANTS` was removed in PR #205, hours after PR #204 shipped with it.

Why: the owner does not want a redeploy only to switch a variable on.

Consequences: the button showed at once in real businesses. What they import is real (patients and visits); importing writes nothing to their Google Calendar and sends no message, but afterwards an imported visit behaves like any visit (reminder, notice when moved or cancelled). The owner merged outside the clinic's hours and tested on the test business right after.

## 2026-11-28 — Claude — An imported visit never writes to the calendar (#189)

Decisions of the owner: "no quiero que google calendar se toque" (2026-11-28) and "manda el calendario" (2026-11-30). Past visits are imported with three outcomes (attended, no-show, cancelled is not imported).

What it means in code: the calendar event belongs to the business. The app copies it and never creates, moves or deletes it, by any path; an event is hidden from the agenda only while it is the exact double of a live imported visit. The rule lives in `src/lib/calendar-import-rule.ts`, and every caller that writes to a calendar must name the visit's channel.

Consequences: moving an imported visit in the app does not move its event, so the event shows again and holds its hour. Imports never write to Google, so a mistake in an import is undone in the app only.

## 2026-11-27 — Claude — The system changes a line's webhook by itself (#154)

Decision of the owner (2026-11-27, "El sistema, solo"): when a business enters the list, the 15-minute round changes the webhook of its line; nobody reconnects a line and no script is run by hand.

Why: the other two ways were a script against the connection, or disconnecting and connecting again, and "Desconectar" deletes the whole row of the line with the bot's identity text.

Lesson of the same day: the connection keeps the webhook's setting in memory, so the call was accepted and the next photo still carried the file. The round now restarts the line once after the call and marks it only when it is open again.

## 2026-11-26 — Claude — #182: WhatsApp files in the panel (rules, store, and what the local test proved)

Decisions of the owner (2026-11-24 to 2026-11-26):
- Files are stored on arrival, in a private store, never under a public address. 16 MB per file, kept 30 days. The app fetches the file; n8n never receives or passes it.
- Limits in total, not only per file: 30 files per contact per business day (only files let in count; the contact is the chat) and 1 GB held per business, plus 1 GB for the whole platform as a server setting. It started at 2 GB per business and went down to 1 GB because the store's free plan gives 1 GB in all. Lesson, the same as #141: a per-item limit does not limit the total; ask "per item or in total, and for whom" before planning.
- View once is never stored: the chat shows a notice. A copy the patient asked to be seen once is not ours to keep.
- No exception to the 30 days. The panel lets the team download; keeping a file in the patient history is a separate ticket.
- Both sides: what the patient sends and what the business sends from its phone.
- Deleting before time is a soft delete: hidden, with who and when, restorable, by the owner and by staff. The copy is destroyed on its original 30th day: hiding never restarts the clock. A file of someone who opted out is stored like their text.
- Whoever can see a file can download it. The bot's reply to a file says that files may be kept up to 30 days and links the privacy notice ("may", because a file over the limit or a view once is not kept).
- The store is the storage of the database provider, in a private bucket, also for local tests (a separate bucket ending in `-test`). The provider's domain may show in the signed link in this version.
- Tests run on the test business only; the other business is not touched. The feature is switched on per business.

Decisions of the architect:
- The store speaks S3 with a key limited to the store, never the key that opens the database. The download name goes in the signed link, not on the object: the provider does not serve back a `Content-Disposition` given at upload.
- Admission is decided with the full message from the WhatsApp connection, never with the workflow's trimmed shape (no size, no caption, no view-once mark there). Unknown size means no download and has its own state, so it can be counted.
- A link already issued may open for up to 5 minutes after hiding; shortening it breaks video playback.
- Anything that arrives as a document only downloads; a PDF opens in another tab. The type comes from the bytes.
- New tables enable row level security in their `up.sql` (every table of the real database has it on).

What the local test proved (2026-11-26, real files sent by WhatsApp to the test business, read from the connection by a script outside the repo): a photo, a voice note, a photo with its caption and a 2.1 MB video can be asked for by their key, pass the real rules and the real store, and show in the panel. It did not prove the production origin (not written), the path through the workflow, nor the bot's reply to a patient.

Lessons:
- A local copy of the database does not isolate WhatsApp: a "Desconectar" click in the local app reached the real connection server. A local app on a copy starts with the connection variables empty.
- The screen `/admin/whatsapp` hides every chat when the business has no WhatsApp connection row.
- Testing the new path found a production loss on the old one: a 2.1 MB video never reached the bot workflow (belongs to #154).

---

## 2026-11-24 — Claude — Google sign-in commented out while #151 is open

Decision: comment out (not delete) the NextAuth Google provider and the buttons of `/login` and `/registro`. The owner then closed customer sign-up as well: `/registro` and `POST /api/auth/register` answer 404 (code kept in `SignupForm.tsx` and as a comment), because hiding only the page would leave account creation open by a direct POST. Known consequence: a new customer cannot create an account on the web. With no provider, `/api/auth/signin/google` does not start a sign-in. Reason: #151 can save a new Google customer in an arbitrary business; the login button was already hidden but `/registro` still showed one and the route was reachable by URL. Owners and staff sign in with email and password, and the Google Calendar connection is a separate flow, so nobody on the panel is affected. Rejected: deleting the code (needed again once #151 is fixed); a flag only in the UI (leaves the route open).

---

## 2026-11-24 — Claude — #146: the host decides which business a session may open (option A, door guard)

Decision: one shared cookie stays; the rule is applied where the session is read, not route by route. `other_business` is an access kind next to `none` and `password_change`: the NextAuth `jwt` callback and `getSessionAccess` compute it, and the session reaches routes and pages empty (`{}`). Reason: 44 routes read `getServerSession` directly and new ones appear; one point covers all of them and fails closed. `/admin` redirects to the session business's subdomain, never its custom domain (the cookie is not sent there, so it would loop through login). Rejected: an `/admin`-only check (leaves the API and customer pages open); one session per subdomain (option B, breaks Google sign-in without a root relay). Lesson: the Host header only decides which business the screen belongs to; the data is always the session's own, so this prevents confusion, it is not a defence against an attacker.

---

## 2026-11-20 — Claude — Panel messages skip the typing pause; only bot replies keep it

Decision: Evolution's `delay` (the 1.5 to 8 seconds of "typing") is sent only for the bot's replies. The owner's message from the panel goes out at once. Reason: the request waits for Evolution to finish the pause, so the owner saw the screen freeze after pressing Enter. The bot keeps its human-like pause through `/api/internal/whatsapp/send` (`typing: true`).

## 2026-11-20 — Claude — Switches are checkboxes; actions with a consequence confirm inside the screen, not with a native dialog

Decision: an on/off setting uses a checkbox row (the label on the left, the control on the right, saved on change), like the reminders card. The business send switch is a checkbox, not a button, because a button whose label changes with the state shows two things at once. Reactivating messages after an opt-out (a consent) is confirmed with a ticked checkbox that enables the button; no `confirm()` dialog, which blocks the tab and does not match the rest of the screens. Reanudar envíos keeps its own confirmation.

## 2026-11-20 — Claude — Checkboxes take the tenant's color in both states (`check-themed`)

Decision: `accent-primary` only paints the checked box; unchecked boxes kept the browser's gray. The shared class `check-themed` (`src/app/globals.css`) gives a neutral border unchecked and the tenant's primary checked, with a white check mark. Use it for every new checkbox. Existing checkboxes in business and products are not migrated yet.

## 2026-11-20 — Claude — One calendar entry point in the schedule header

Decision: "Google Calendar sincronizado" / "Outlook Calendar sincronizado" (with the account and a check icon) is the only calendar control in the header, and it links to App Store. When nothing is connected the same control reads "Conectar calendario". The separate "Integrations" button was removed: the sidebar already has App Store, and both buttons led to the same page. The text is generic because Outlook is also supported, not only Google.

## 2026-11-18 — Claude — Keep Evolution/Baileys, harden it (D1), do not migrate to Meta Cloud API

Decision: stay on Evolution API + Baileys. Meta Cloud API was priced (since Oct 2026 it also charges bot replies after 1,000/number/month; a full Pro tenant ≈ MXN 1,425/month) and deferred on cost. Evolution must not sit in front of Meta either. The owner's master prompt sets the goal: reduce preventable risk, keep the provider replaceable, never claim ban protection, never evade (no number rotation, no artificial warm-up). Plan in four deliveries (security; central messaging service + outbox + shadow policy; strict consent + opt-out + quiet hours; risk states + circuit breaker + kill switches).

D1 shipped on branch `feat/whatsapp-security-d1` (no schema change): `src/lib/messaging/evolution-adapter.ts` as the only Evolution caller, TLS validated, per-instance tokens (global key no longer stored), signed webhooks for n8n JWT Auth. See CHANGELOG 2026-11-18.

Lesson / incident: commit `dade484` (2026-10-26) committed `n8n/workflows/*.json` with the live `EVOLUTION_API_KEY`, `INTERNAL_API_KEY` and `OPENROUTER_API_KEY` to the public repo. The folder is git-ignored now, but the values remain in history. Treat as compromised; rotation (Evolution server, OpenRouter dashboard, Vercel, n8n) is the fix, not history rewriting. Owner will rotate at the end of the implementation.

---

## 2026-07-21 — System — Initial scaffold

Multi-agent SDLC team scaffolded under `.agents/`. Agents: Orchestrator, BA, Architect, Designer, Dev, Code Reviewer, Tester, Security, DevOps, SRE, Docs.

Human gate required before DevOps/SRE stages (pre-prod deploy) until team has a track record.

---

## 2026-07-21 — Dev — Date-based session TTL

`ScheduleInterviewModal` now stores `expiresAt` as 23:59:59.999 local on the selected interview date, not a fixed 3-hour window. Firestore schema updated with `interviewDate` (YYYY-MM-DD) and `interviewTime` (HH:MM) fields.

---

## 2026-07-21 — Dev — Fullscreen ending overlay

`Room.jsx` shows a fullscreen blur-overlay while `ending === true`. Stages: closing → generating → saving → auditing. Pattern matches `PositionsManager` "Generating Question Bank" modal.

---

## 2026-07-21 — Dev — Presto AI branding

AI co-pilot renamed "Presto AI" across all UI, document titles, and locale strings. No references to third-party model names in the user-facing UI.

---

## 2026-07-27 — Orchestrator — AI Question Bank & Report Refactor Sprint

Full pipeline run: BA → Dev → Code Reviewer → DevOps. Fast-tracked (no schema/design changes).

Decisions made:
- `GENERATE_SYSTEM` now requires exactly 3 challenges (MCQ-easy, open-medium, code-hard). No more 4–6 variable count.
- Code challenge prompt must end with full-credit pseudocode note. Rubric must award pseudocode same as syntactically complete code.
- 12–15 questions required; at least 40% must be theoretical/conceptual to prevent all-behavioral banks.
- `TRANSCRIPT_CLEANUP_SYSTEM` added: fast pre-pass using `gpt-4o-mini` inside `handleEvaluateSession` to fix STT errors and remove echo lines before evaluation model runs. Non-fatal — falls back to raw transcript on error.
- `SessionReport.jsx`: `reviewerName` removed from both JSX banner and HTML/PDF export. Only role title (e.g., "Technical Interviewer") + date shown. Email-derived username (e.g., YANKEES00000) no longer appears anywhere in reports.
- Worker deployed: Version ID `76ca9f9a-1541-48a4-9c3b-7bb592d52eb9` at https://sdet-ai-worker.yankees00000.workers.dev

---

## 2026-07-28 — Orchestrator — LLM Model Switch: Claude → Qwen3

**Pipeline**: Architect analysis → Dev (config) → DevOps. Config-only change — no application code modified.

**Decisions made:**
- All 5 flagship slots (`PARSE`, `GENERATE`, `EVALUATE`, `BIAS`, `CV`) switched from `anthropic/claude-sonnet-4.5` → `qwen/qwen3-235b-a22b` (~85% cost reduction, $0.455/$1.82 per 1M tokens).
- Both fast slots (`LIVE`, `CUSTOM`) switched from `anthropic/claude-3.5-haiku` → `qwen/qwen3-30b-a3b` (~95% cost reduction, $0.05–$0.12/$0.20–$0.50 per 1M tokens).
- Qwen3-235B chosen over Qwen2.5-72B: newer architecture, superior structured JSON compliance, better instruction following at depth — critical for our dense prompt schemas.
- Qwen3-30B (MoE, 3B active) sufficient for simple tasks (STT cleanup, custom question variation).
- Model IDs are unpinned (no `-2507` suffix) to automatically benefit from future quality updates.
- Architect rationale: our worker uses single-shot JSON-in/JSON-out calls — no persistent agentic context needed — making Sonnet's agentic superiority irrelevant here.
- Worker deployed: Version ID `d4d04026-2b37-48d3-bd98-a7a360216766` at https://sdet-ai-worker.yankees00000.workers.dev

---

## 2026-07-28 — Orchestrator — Free Model Hybrid Sprint

**Pipeline**: Architect analysis (live API scan) → Dev (config) → DevOps. Config-only, no code change.

**Free model inventory scanned**: 17 models via `/api/v1/models`. Only 3 viable for Presto AI (JSON + tools + sufficient context).

**Decisions made:**
- `LIVE` switched from `qwen/qwen3-30b-a3b` → `google/gemma-4-26b-a4b-it:free` (STT cleanup — simple task, JSON supported, 262K context, free)
- `CUSTOM` switched from `qwen/qwen3-30b-a3b` → `google/gemma-4-31b-it:free` (AI co-pilot Q&A — simple task, JSON supported, free)
- All 5 critical slots (PARSE, GENERATE, EVALUATE, BIAS, CV) remain on `qwen/qwen3-235b-a22b` — quality/reliability non-negotiable for user-facing outputs
- `nvidia/nemotron-3-super-120b-a12b:free` noted as best overall free model (120B MoE, JSON+tools, 262K context) — candidate for future PARSE/BIAS/CV if quality validates
- Architect rationale: savings vs Qwen3 are ~$0.002/session; not worth risking EVALUATE or GENERATE quality on free models with no SLA
- Worker deployed: Version ID `ebdc98cb-94ea-4721-a2da-29b1651fbd63` at https://sdet-ai-worker.yankees00000.workers.dev

---

## 2026-07-28 — Orchestrator — Question Bank Approval & Modification Workflow

**Pipeline**: BA Requirements → Architect Design → Dev Implementation → Code Reviewer → Docs.

**Decisions made:**
- New position fields: `questionsApproved: boolean` (defaults `false`), `questionsApprovedAt: Timestamp`, `questionsApprovedBy: string`.
- Interview Scheduling Gate: "Schedule Interview" button in `PositionDetail` is disabled with an explanatory tooltip until `questionsApproved === true`.
- Editing Workflow: Staff can edit question prompts, titles, rubrics, weights, categories, and challenge titles/prompts/rubrics prior to approval via modal editors.
- Immutability Lock: Clicking "Approve Question Bank" locks the question bank permanently (`🔒 Approved & Locked` badge). All edit controls are removed post-approval.
- i18n strings added to both `en.json` and `es.json`.
- Build verified with `npm run build` (0 errors).

---

## 2026-08-21 — Orchestrator — AI Prompt Engineering Sprint

**Pipeline**: Fast-track — Dev → Code Reviewer → Docs (no UI/schema change).

**Problems fixed:**
1. `GENERATE_SYSTEM` triple "Output raw JSON ONLY" → collapsed to one directive at top.
2. `[ignoring loop detection]` duplicated in both `EVALUATE_SYSTEM` and the user prompt → removed from system message, kept only in user prompt where it has effect.
3. `== MANDATE FOR ALL EVALUATIONS ==` block in `handleEvaluateSession` user prompt restated rules already in `EVALUATE_SYSTEM` → removed from user prompt (~200 tokens saved per evaluation call).
4. `cvText` raw fallback cap: 3,000 → 1,000 chars; never sent when `cvAnalysis` struct already exists.
5. `TRANSCRIPT_CLEANUP_SYSTEM` slimmed from 5 rules → 2 core rules; schema enforces the rest (~120 tokens saved per cleanup pre-pass).
6. `GENERATE_SYSTEM` phase count floor aligned: Phase 1 (5-7) + Phase 2 (5-7) + Phase 3 (4-6) = minimum 15 questions. Inline JS `// comments` inside JSON schema string removed (invisible to model, wasted tokens).
7. `orchestrator/system_prompt.md` replaced: was incorrectly storing the QB-generator prompt verbatim. Now contains the Orchestrator agent's actual SDLC coordination instructions (decompose, route, gate, ledger update). QB-generator prompt lives exclusively in `worker/src/index.js` as the single source of truth.

**Token savings**: ~1,000–1,500 tokens per full interview evaluation session. Primary benefit: smaller prompts reduce prompt-processing time, lowering timeout risk on `/evaluateSession`.

---

## 2026-08-24 — Orchestrator — GENERATE_SYSTEM Hotfix (Sequence Ordering Regression)

**Pipeline**: Fast-track hotfix — Dev → Code Reviewer (build) → Docs.

**Root cause**: The 2026-08-21 prompt engineering sprint over-trimmed `GENERATE_SYSTEM`. While collapsing redundant output directives and removing invisible JS comments was correct, the sprint also stripped these substantive quality sections that directly control model output behavior:
- `== SEQUENCE ORDERING ==` — the rule that enforces easy→hard ordering and explicitly forbids grouping by category. Without it, the model produces questions grouped as "all Domain Fundamentals, then all Tools, then all Behavioral" — exactly the "numbers in disorder" symptom reported.
- `== SENIORITY CALIBRATION ==`, `== TECH STACK COVERAGE ==`, `== DOMAIN SCENARIOS ==`, `== THEORETICAL vs EXPERIENTIAL QUESTION BALANCE ==`, `== QUESTION QUALITY RULES ==`, `== WEIGHT GUIDANCE ==`, `== MCQ DISTRACTOR QUALITY ==`, `== CODE CHALLENGE RULES ==`, `== TIME-BOX CONSTRAINT ==`, and the full 13-point `== FINAL CHECK ==`.

**Fix**: Restored all stripped sections into `GENERATE_SYSTEM` while keeping the valid optimizations from the previous sprint (single output directive, no invisible JS comments, aligned phase counts floor at 15). The full 13-point FINAL CHECK is now at item 14 with the phase count rule appended.

**Lesson learned**: In system prompts, structural/behavioral rules are not "redundant prose" — they are executable constraints. Only strip true duplicates (same rule stated twice in the same message). Never strip a rule section just because the information feels implied by the schema.

---

## 2026-08-24 — Orchestrator — Hotfix: User Prompt Rule Duplication (Model Echo)

**Pipeline**: Fast-track hotfix — Dev → Code Reviewer (build) → Docs.

**Symptom**: `POST /generateQuestionBank` returned 502 — "Model did not return valid JSON". Model output was: "We need to produce raw JSON only, no markdown. Provide questions array (15-20 items)..." — the model was echoing the instructions instead of executing them.

**Root cause**: The `handleGenerateQuestionBank` user prompt contained a full `== GENERATION INSTRUCTIONS ==` block + 7-point `Before returning, verify:` checklist (L469–494) that duplicated every rule already in `GENERATE_SYSTEM`. Total instruction payload was effectively doubled. When a model receives the same rules twice — once as system and once as user — it enters "acknowledgement mode": it summarizes and restates the instructions rather than executing them. This is a well-known LLM failure mode for oversized/contradictory prompts.

**Fix**: Stripped the user prompt down to pure data: role context header + numbered tech skill list + nice-to-have list + soft skills list + one-line execution trigger ("Generate the question bank now."). All behavioral rules (phase structure, ordering, constraints, verify checklist) stay exclusively in `GENERATE_SYSTEM`.

**Design principle established**: System prompt = HOW to generate. User prompt = WHAT to generate (data only). Never repeat behavioral rules in the user message when they are already in the system message.

## 2026-09-04 — Orchestrator — LangGraph Migration: Interview AI Pipeline

**Pipeline**: Fast-track — Dev → Code Reviewer (build) → Docs. No schema/UI change.

**What changed**: Migrated the Cloudflare Worker AI pipeline from flat sequential handler functions to **LangGraph StateGraphs** (`@langchain/langgraph/web`).

**New files**:
- `worker/src/state.js` — shared state type definitions and constants (`MAX_CHUNKS`, `KIND_ORDER`, etc.)
- `worker/src/graphs/evalGraph.js` — `InterviewEvalGraph` with 5 nodes: `transcriptCleanup → buildPrompt → evaluate → biasAudit → formatOutput`
- `worker/src/graphs/questionBankGraph.js` — `QuestionBankGraph` with retry loop: `buildPrompt → generate → validate (→ retry ≤2x | → markdownFallback) → formatOutput`

**Modified**: `worker/src/index.js` — `handleEvaluateSession` and `handleGenerateQuestionBank` now delegate to compiled LangGraph graphs. All other handlers unchanged. ~425 lines of inline sequential logic removed from index.js.

**Public API surface**: Unchanged. Same endpoints, same request/response shapes, same Firebase auth.

**Build verified**: `wrangler deploy --dry-run` → exit 0, bundle 2861 KiB / 534 KiB gzip (well within 25 MiB limit).

**Key benefits**:
- Each AI step is now a named, testable node (not buried inline)
- `QuestionBankGraph` retries generation up to 2x before markdown fallback — more robust than the single-shot old handler
- Bias audit is now part of the eval graph pipeline — result returned inline as `_biasAudit` in the evalSession response, eliminating the need for a separate React `/biasAudit` call
- Typed intermediate state enables easier debugging and future extension (e.g. adding a `validateReportNode` is now trivial)

---

## 2026-09-14 — Orchestrator — NewAigent AI Token Credits & Spending Cap Engine

**Pipeline**: BA Requirements → Architect Design → Dev Implementation → Code Reviewer → Docs.

**Context & Decisions:**
- **Problem**: Multi-tenant tenants running on Starter tier ($15 USD) or custom tiers required hard guardrails to prevent runaway AI consumption via OpenRouter across chat assistant, social campaigns, and WhatsApp workflows.
- **Data Model**: Added `AiTokenLedger` model mapped to monthly billing cycles (`periodStart` to `periodEnd` UTC boundaries) with prompt and completion token accounting and USD expenditure tracking. Added `pausedByCredits: Boolean` on `SocialCampaign`.
- **Cost Formula**: Built in `src/lib/credits.ts` utilizing `OPENROUTER_INPUT_PRICE_PER_M` ($3.00/1M) and `OPENROUTER_OUTPUT_PRICE_PER_M` ($15.00/1M).
- **Enforcement Flow**:
  - `POST /api/chat`: Pre-flight check via `enforceCredits()`. If spent >= limit, returns HTTP `402 Payment Required`. Frontend blocks input and triggers sonner toast alert.
  - `GET /api/campaigns/social/due`: Excludes campaigns where `pausedByCredits = true`. Performs real-time tenant credit check, immediately calling `pauseCampaignsForTenant()` if exhausted.
  - External automation reporting: `POST /api/internal/tokens/report` accepts token usage from external n8n workflows with `x-internal-key`.
- **Recharge & Resumption**:
  - `POST /api/credits` generates a Stripe Checkout session ($15 USD top-up).
  - Stripe webhook (`checkout.session.completed`) calls `rechargeCredits()`, increments `creditLimitUsd`, and automatically reactivates paused campaigns via `resumeCampaignsForTenant()`.

---

## 2026-09-14 — Dev — Layout & Dynamic Theming Engine Fixes

**Pipeline**: Dev → Code Reviewer → Docs.

**Decisions & Lessons Learned:**
1. **CSS Containing Block Clipping with Backdrop Blur**:
   - *Symptom*: When `CreditsDrawer` was placed inside `AdminSidebar`, its width was cut off horizontally.
   - *Root Cause*: Parent container `aside` had `backdrop-blur-md` and `overflow-hidden`. In modern CSS, `filter` or `backdrop-filter` creates a new containing block for `position: fixed` child elements, constraining fixed elements to the parent's boundary.
   - *Resolution*: Portaled `CreditsDrawer` directly to `document.body` using React `createPortal`.
2. **Left-Side Positioning**:
   - Moved drawer from right-side slide-over to left side (`left-0`, `border-r`, `slide-in-from-left`) to preserve visual alignment and natural navigation alongside the left sidebar.
3. **Dynamic Typography & Tenant Theme Inheritance**:
   - *Symptom*: Modals/drawers escaping to `document.body` fell back to system default fonts instead of the tenant's chosen font in `/admin/apariencia` (`ThemeConfig.fontFamily`).
   - *Resolution*: Bound `--font-family-base` on `<html>` and `<body>` in `src/app/layout.tsx` and dynamically injected `:root` variables in `src/app/admin/layout.tsx`. Portaled elements explicitly apply `style={{ fontFamily: "var(--font-family-base), system-ui, sans-serif" }}`.

---

## 2026-09-14 — Architect — Prioritized 5-Model Cascade & Monetization Architecture

**Pipeline**: Architect Design → Dev Implementation → Code Reviewer → Docs.

**Strategic Rationale & Implementation:**
- **Business Alignment**: Free-only models eliminate tenant credit exhaustion, undermining the $15 Stripe recharge revenue stream. Paid flagship models must lead the stack to consume the $15 allowance legitimately while providing top-tier Spanish CRM tool-calling autonomy.
- **5-Model Priority Stack**:
  1. `anthropic/claude-3.5-sonnet` (Primary paid driver, $3.00/$15.00)
  2. `openai/gpt-4o` (Secondary paid failover, $2.50/$10.00)
  3. `google/gemini-2.0-flash-exp:free` (High-speed 1M context zero-cost fallback)
  4. `meta-llama/llama-3.3-70b-instruct:free` (Open-weights function-calling fallback)
  5. `deepseek/deepseek-chat:free` (671B MoE zero-cost resilience safety net)
- **Dynamic Accounting**: `computeTokenCost` inspects the responding model. Free models log $0.00 USD spend to protect user balances during outages, while paid models deduct at their designated rates.

---

## 2026-09-14 — Architect & Dev — Platform AI Metering & SaaS Arbitrage Engine

**Pipeline**: Architect Design → Dev Implementation → Code Reviewer → Docs.

**Strategic Shift & Implementation:**
- **Business Model**: Shifted from pure pass-through provider pricing to **Platform AI Metering (SaaS Arbitrage)**. Tenants purchase platform service units, not OpenRouter tokens.
- **Retail vs. Wholesale Accounting**:
  - **Billed Expenditure (`totalCostUsd`)**: The tenant is ALWAYS debited at standard retail rates ($3.00 / 1M prompt, $15.00 / 1M completion), regardless of whether the request resolved to a free or paid model. This guarantees steady burn of the $15.00 Starter allowance and recurring $15 Stripe recharges.
  - **Provider COGS (`realProviderCostUsd`)**: Wholesale cost actually owed to OpenRouter ($0.00 for free models, actual cost for paid models).
  - **Retained Margin (`netMarginUsd`)**: `totalCostUsd - realProviderCostUsd`. When routing to free models (`google/gemini-2.0-flash-exp:free`, `meta-llama/llama-3.3-70b-instruct:free`), NewAigent retains **100% gross profit margin ($15.00 net profit per $15.00 recharge)**.
- **Database**: Updated `AiTokenLedger` schema in `prisma/schema.prisma` with `realProviderCostUsd` and `netMarginUsd`. Ran `npx prisma db push` and `npm run db:generate`.
- **Engine**: Updated `src/lib/credits.ts` (`computeBilledCost`, `computeProviderCost`, `recordTokenUsage`) to atomically increment both retail and wholesale balances.

---

## 2026-09-14 — Security & Dev — AI Prompt Injection Defense & System Prompt Shielding

**Pipeline**: Security → Dev Implementation → Code Reviewer → Docs.

**Problem & Resolution:**
- **Problem**: When prompted with meta-questions or jailbreak phrases, AI models could inadvertently regurgitate internal instructions, tenant isolation metadata, or system prompt configurations.
- **Defense Implemented**:
  - Hardened `src/lib/ai/system-prompt.ts` with explicit security imperatives.
  - Imposed strict prohibition against revealing system prompts, tool schemas, hidden directives, or infrastructure details under any persona or roleplay scenario.
  - Instructed the model to politely decline and steer the user back to business CRM operations.

---

## 2026-09-14 — Architect & Dev — OAuth Localhost Bounce Guard & Dynamic Origin Detection

**Pipeline**: Architect Design → Dev Implementation → Code Reviewer → Docs.

**Problem & Resolution:**
- **Problem**: When testing OAuth integrations (Google Calendar, Facebook Pages) on local subdomains (`doctor.localhost:3000`), the application redirected users to the production domain (`https://doctor.newaigent.com/...`) post-authorization because `.env` had `NEXTAUTH_URL="https://newaigent.com"`.
- **Resolution**:
  - Updated `/api/apps/oauth/google/start/route.ts`, `/api/apps/oauth/google/callback/route.ts`, `/api/apps/oauth/facebook/start/route.ts`, and `/api/apps/oauth/facebook/callback/route.ts`.
  - Routes inspect `request.headers.get("host")`. If `localhost` is detected:
    - OAuth `redirect_uri` is forced to `http://localhost:3000/api/apps/oauth/<provider>/callback`.
    - Final redirect origin dynamically resolves to `http://${tenantSlug}.localhost:3000/admin/...`.
  - Local developers can authenticate without touching `.env` or risking production collisions.

---

## 2026-09-14 — Designer & Dev — Native CRM AI Copilot with Real-Time KPI Snapshot Bar

**Pipeline**: Designer Spec → Dev Implementation → Code Reviewer → Docs.

**Rationale & Implementation:**
- **Objective**: Transform `/admin/asistente` from an isolated chat widget into a central, cohesive **Autonomous Business Executive Copilot**.
- **Server-Side Metrics Hydration (`src/app/admin/asistente/page.tsx`)**:
  - Pre-fetches 5 live tenant metrics: monthly paid revenue, monthly paid orders, pending order backlog, active product catalog, and active social campaigns.
- **Interactive KPI Snapshot Bar (`src/components/chat/ChatAssistant.tsx`)**:
  - 4 interactive metric cards with subtle hover effects and "Preguntar ↗" buttons.
  - Clicking any card auto-injects an analytical business inquiry into the chat input and fires the query to the Copilot.
- **Executive Navigation Shortcuts**:
  - Header shortcut pills for direct jumping to Pedidos, Agenda, Catálogo, and Campañas.
- **Visual Polish & Branding**:
  - Replaced bright red user bubbles with sleek dark slate (`bg-gray-900 text-white`).
  - Replaced generic assistant bubbles with verified business copilot badges (`Copiloto · {tenantName} · Datos Reales`).
  - Removed "Powered by Claude" in favor of native platform guarantee.
  - Fully localized in Spanish and English (`src/i18n/`).

---

## 2026-09-14 — Dev — Standalone AI Triage & Onboarding Retirement

**Pipeline**: Dev Implementation → Code Reviewer → Docs.

**Decision & Implementation:**
- Deprecated standalone AI Triage & Onboarding card in `/admin/apps` and removed the "Pacientes/Triage" sidebar navigation link (`AdminSidebar.tsx`).
- Customer management is natively unified into core CRM customer records and conversational copilot queries.

---

## 2026-09-14 — Dev & Docs — Mandatory local-utils/ Directory Rule Enactment

**Pipeline**: Docs & Rules Synchronization.

**Rule Enacted**:
- All ad-hoc testing utilities, DB inspection scripts, webhook simulators, and non-production scripts must reside strictly inside `local-utils/`.
- No scratch scripts permitted in root, `scratch/`, or `src/`.
- Codified across `CLAUDE.md`, `spec.md`, `.agents/AGENTS.md`, and `.agents/dev/system_prompt.md`.

---

## 2026-10-17 — Architect & Dev — Unified Scheduling Hub & External Calendar Normalization

**Pipeline**: BA Requirements → Architect Design → Dev Implementation → Code Reviewer → Docs.

**Problems & Resolutions:**
1. **Multi-Calendar Fragmentation**: The CRM previously segregated appointments into separate tabs ("Gestión de Citas" vs "Vista Calendario") which displayed conflicting KPI metrics (e.g. 1 native appointment vs 2 total events) and duplicated calendar UI components.
2. **Consolidated Single View (`/admin/citas`)**:
   - Replaced multi-calendar tabs with **one unified agenda** combining native CRM appointments and external Google/Microsoft calendar events.
   - Built an interactive **Mini-Calendar** sidebar that reflects dot indicators for any appointment regardless of origin, allowing seamless date filtering without page reloads.
   - External events are normalized via `src/lib/external-calendar.ts` and delivered via `GET /api/appointments` alongside native bookings.
   - Google Calendar appointments feature verified integration badges and direct "Abrir en Calendar ↗" deep-links.
   - `/admin/calendario` redirects directly to `/admin/citas`.
3. **Automated Patient Notification**:
   - Marking an appointment `CONFIRMED` via `PATCH /api/appointments/[id]` dispatches a personalized WhatsApp notification to the patient detailing doctor name, service, date, time, and duration.

---

## 2026-10-17 — Dev & Security — Evolution API v2 Configuration Invariants & QR Polling Handshake Fix

**Pipeline**: Dev Implementation → Security & Integration Verification → Docs.

**Problems & Resolutions:**
1. **QR Modal Freezing (`WhatsAppModal`)**:
   - When scanning the QR code from mobile devices, the modal remained stuck on "Waiting for you to scan the QR".
   - **Root Cause**: The status polling route called `/instance/connect` on every 3-second cycle, which reset the Baileys socket while the phone was attempting the handshake. Furthermore, `/instance/connectionState` returned delayed states compared to real-time instance tables.
   - **Fix**: Replaced disruptive connect calls with read-only inspection via `fetchInstances?instanceName=${instanceName}`, detecting `connectionStatus === "open"` and extracting `ownerJid` instantly.
   - Polling interval set to 2000ms with automatic 1.2s exit animation and mount check for pre-authenticated sessions.
2. **Evolution API Instance Configuration Flags**:
   - Enforced required flags in `POST /api/apps/connect/whatsapp` during instance creation and explicit `/settings/set` + `/webhook/set` sync:
     - `events: ["MESSAGES_UPSERT"]`
     - `webhookBase64: true`
     - `rejectCall: true` (Reject Calls)
     - `groupsIgnore: true` (Ignore Groups)
     - `readMessages: true` (Read Messages)
     - `alwaysOnline: true` (Always Online)
     - `readStatus: false` (Read Status disabled)
     - `syncFullHistory: false`
   - Verified live against Evolution API instance database.


---

## 2026-10-17 — Dev — Vertical-Aware UX: Hide Ecommerce Elements for Service Tenants

**Pipeline**: Dev Implementation → Docs.

**Problem & Rationale:**
- Service-based tenants (`HEALTH`, `TOURISM`, `PETS_HOTEL`) operate entirely through `Appointment` and never create physical `Order` records.
- Previously, the admin sidebar always displayed "Pedidos" and the public storefront Navbar always showed the shopping cart icon and "Mis Pedidos" link, causing confusion and dead-end routes for clinic/service users.

**Changes Implemented:**

### Admin Sidebar (`src/components/admin/AdminSidebar.tsx`)
- Added `isOrders?: boolean` flag to `NavItem` interface.
- Computed `isEcommerce = vertical === "ECOMMERCE"` alongside existing `isHealth`.
- Tagged the Pedidos nav item with `isOrders: true`.
- Filter rule: `if (item.isOrders && !isEcommerce) return false` — hides "Pedidos" for all non-ecommerce verticals.

### Public Layout (`src/app/(public)/layout.tsx`)
- `getTenantPublicData()` now fetches and returns `vertical` from the `Tenant` record.
- Passes `isEcommerce={vertical === "ECOMMERCE"}` as a prop to `<Navbar>`.

### Public Storefront Navbar (`src/components/shop/Navbar.tsx`)
- Added `isEcommerce?: boolean` prop (defaults to `true` for backwards safety).
- Four elements now conditionally rendered only when `isEcommerce` is true:
  1. Desktop shopping cart icon button (top-right)
  2. Mobile drawer cart link
  3. Desktop "Mis Pedidos" user pill (authenticated state)
  4. Mobile drawer "Mis Pedidos" link (authenticated state)
- "Mis Citas" link remains visible for all verticals.

**Vertical Matrix (Post-Change):**

| Vertical | Admin: Pedidos | Storefront: Cart | Storefront: Mis Pedidos | Storefront: Mis Citas |
|---|---|---|---|---|
| `ECOMMERCE` | ✅ | ✅ | ✅ | ✅ |
| `HEALTH` | ❌ | ❌ | ❌ | ✅ |
| `TOURISM` | ❌ | ❌ | ❌ | ✅ |
| `PETS_HOTEL` | ❌ | ❌ | ❌ | ✅ |





## 2026-10-20 — Architect & Dev — WhatsApp AI Bot and Separate Reminders Workflow

**Pipeline**: Architect Design → Dev Implementation → Docs.

**Decisions made:**
- **Reminders in their own workflow, no LLM.** Deterministic sending every 15 minutes. The bot's chat workflow stays focused on conversation.
- **Patient identity is the WhatsApp number.** Bookings and changes require the number that made the booking.
- **Prices can be quoted, never changed or discounted.** The prompt and the backend both enforce it; the price comes from the Product record.
- **Reminder offsets configured per tenant in the CRM** (`reminderOffsetsMinutes`, default 24 h and 2 h). One message per run, all reached offsets marked as sent.
- **Free OpenRouter models kept for now** for the bot. Quality checks on tool calling are the open risk.
- **Secrets stay hardcoded in the n8n workflows** because this n8n instance has no environment variables or credentials for those values. Rotate them when that changes.
- **Evolution API kept.** Migration to WhatsApp Cloud API (Meta) is planned, not started.

**Lessons learned:**
1. In n8n, `$('Node').item` fails inside tool and Code nodes with "No data found from `main` input". Use `$('Node').first().json`.
2. `$env` is not available in this n8n instance.
3. A connected output parser makes free models fail with "Received tool input did not match expected schema". Keep the agent without one.
4. Tool results and old memory influence the model. Clear the test session's memory after changing the prompt, or the model copies the old replies.
5. Apply `npm run db:push` before activating the reminders workflow.

**Open items:** live test of the bot end to end, reminder migration, CRM reminder settings, Meta migration.

## 2026-10-20 — Designer & Dev — Minimal UI skill and tenant restyle

**Decision:** Tenant screens (CRM, storefront, login/registro) move to a flat, neutral style like Claude or ChatGPT. The tenant's saved colors and font are kept. Dark NewAigent brand pages (landing, legal, billing, 404) are out of scope.

**What was built:**
- Skill `.claude/skills/minimal-ui/` with `references/style-spec.md`.
- `local-utils/minimal-ui/audit.js` (report) and `restyle.js` (codemod, dry run by default). Scope and rules in `config.js`.
- Shared classes in `src/app/globals.css` (`btn-*`, `input`, `card`, `badge`) rewritten to the spec.

**Lessons:**
- Tenant colors must be applied as tokens (`primary`, `secondary`, `accent`) with opacity modifiers. Decorative gradients and tinted panels were the main source of visual noise.
- Codemod rules must match whole class tokens. Removing a class leaves extra spaces, so the script collapses double spaces only on changed lines.
- Status colors (paid, error, pending) and third-party brand colors (Facebook, Instagram, Google, WhatsApp, PayPal) stay as they are.

**Open:** manual items from the audit (gradients, tinted icon circles and badges) need a per-screen decision.

## 2026-10-20 — Dev — Country code selector and mandatory WhatsApp number

**Decision:** Clients and the tenant store phone numbers as `+<dial><digits>`. The WhatsApp number of the business is required, because WhatsApp, reminders and the storefront button depend on it.

**What changed:**
- `src/lib/phone.ts`: country list, `buildFullPhone` (builds `+CC...`, a leading `+` overrides the selector) and `splitFullPhone` (splits a stored number for editing; numbers without `+` fall back to +52).
- `BookingFlow.tsx` and `/admin/negocio`: country selector next to the phone input.
- `PATCH /api/tenants/business`: `whatsappNumber` is required, format `^\+\d{8,15}$`.
- Business page: required field and the same check before submit.

**Lessons:**
- Keep one parser and one formatter for phone numbers. Two copies would drift.
- `formatWhatsAppNumber` in `src/lib/whatsapp.ts` still treats a 10-digit number as Mexican. Numbers stored with `+CC` pass through it unchanged, so only old numbers rely on that default.

**Open:** existing tenants without a number must add one on their next save. The reminder and bot flows were not tested with the new format.

## 2026-10-20 — Orchestrator — Multi-tenant rules added to CLAUDE.md

**Decision:** Every UI or data-formatting change is designed as a rule for all tenants. A screenshot is one case, not the spec.

**What changed:** `CLAUDE.md` has a new section "Reglas Multi-Tenant (Pensar en Todos los Negocios)" under the tenant style rules. It covers no tenant-specific data, free text shown as written (no parsing of bot or patient text), and the checks to run before closing a UI change (empty, long, other vertical, dark mode, extreme tenant colors).

**Lesson:** A note-formatting helper built from one appointment note broke on other bot output. The rule now asks to fix the format at its source.

## 2026-10-20 — Dev — Calendar mirror and clinic time

**Decision:** The appointment row is the source of truth. The connected calendar (Google or Outlook, one per tenant) only mirrors it. The row stores `externalProvider` and `externalEventId`, and every listing hides calendar events that a row already mirrors. Web and bot bookings share one service (`appointments-service.ts`).

**Decision:** Times chosen by the patient are clinic wall time (`-06:00`). They are built and read with `src/lib/clinic-time.ts`.

**Lesson:** Building a time with a `Z` suffix stored a 17:00 slot as 11:00 in Mexico, and availability then blocked the wrong hour. A second bug was similar: the admin card showed the account email, not the email the patient typed. Store what the patient typed in its own column.

**Open:** Existing web bookings made before the time fix are 6 hours early. Not corrected yet.

## 2026-10-20 — Dev — Per-contact bot switch and owner replies

**Decision:** The bot's own reply is stored under a `bot-` key before it is sent. Evolution's echo of that reply is recognized by content within 60 s for the same contact (JID or alt JID), and an echo neither stores a second row nor pauses the bot. Any other `fromMe` message is the owner writing to the contact, so it pauses the bot.

**Decision:** A chat with no row is answered. The contact-status check fails open only for that case; a failed call stops the workflow run, which is a known gap.

**Lesson:** Matching the echo by key alone fails: the bot's reply and its echo have different keys. Storing the reply first and matching by content keeps the pause logic correct without relying on Evolution's key format.

**Open:** Echo matching for `@lid` contacts depends on Evolution sending `remoteJidAlt`. Verify with a real event before relying on it.

## 2026-10-20 — Dev — Fail closed on the bot pause check

**Decision:** If the contact-status or pending check fails, the n8n run stops and the bot does not answer. Only an explicit `botEnabled: true` lets it reply.

**Lesson:** The pause check was returning 404 in production because the route had not been deployed. `onError: continueRegularOutput` hid that, and the bot kept answering paused contacts. A fail-open check hides exactly the failure it exists to catch. `local-utils/check-prod-routes.mjs` now lists the routes the workflows need.

## 2026-10-20 — Dev — One booking schedule and bookable items

**Decision:** Booking hours come from one weekly schedule on the tenant (`businessHours`), used by the web and the bot. Only items with `isBookable` (tenant booking on and `requiresBooking`) can be booked. Other items are information only.

**Lesson:** Hours were hard-coded in two places and disagreed: the web used Mon-Sat 09-18 and the bot used every day 08-20. A 1000-minute service showed slots on the web and none in the bot, which is correct, because no start time fits. The web list ignored the duration. The bot prompt was also stored whole in chat memory on every turn, so the 12-message window held mostly prompt copies and customer names dropped out.

**Open:** `npm run db:push` for `Tenant.businessHours` has not been run. Run `local-utils/backfill-requires-booking.mjs` before deploying. Test the bot with a 1000-minute service and with an information-only item after deploy.

## 2026-10-21 — Dev — Patient history by phone key

**Decision:** A patient is the phone digits of the tenant's visits, normalized to `52` + 10 digits. `Appointment.patientKey` stores it, so the patient list is one grouped query. Clinical notes are one row per visit (`AppointmentNote`) and keep the patient key.

**Lesson:** Two phone formats for one person (`+52...`, `521...`, and 10 digits with no country code) split the history, so the key rule has to cover all three. In PostgreSQL, `'D'` did not strip the `+` in our setup; `'[^0-9]'` works. Test the SQL in a rolled-back transaction before the real statement, and print the groups it produces.

**Open:** The `appointments.patientKey` column, its index and the backfill are not applied yet; the patient page and the notes saves need them. Restart the dev server after the statements run.

## 2026-10-21 — Dev — Credit handling, owner alerts, shared OpenRouter balance

**Decision:** All tenants share one OpenRouter account with no per-tenant key. Reordered `OPENROUTER_MODELS` to try free models first and paid models last, since a $10 top-up permanently raises the account-wide free-model cap (50 to 1000 requests/day) and Claude Sonnet 4.5's real cost already equals its retail billing rate (zero margin). Added a credit gate to the WhatsApp bot (`bot/context` returns `creditExhausted`; n8n's "Guard: Credits OK" skips the LLM call and sends a fixed degrade reply once a tenant's monthly credits are exhausted) and an error branch on "Bot Agent" (`onError: continueErrorOutput`) so a total model-cascade failure sends the customer a fixed apology instead of silence.

**Lesson:** The `isPaused` block in `recordTokenUsage` looked like a one-shot gate but isn't — it re-asserts `isPaused: true` on every call while exhausted, so a notification added there needs to compare the ledger's *prior* `isPaused` value first, not just the current exhausted status, or it fires on every message instead of once per billing period.

**Open:** Owner alerts go to `Tenant.whatsappNumber` (the business's own WhatsApp, no separate owner-phone field exists). Bot-failure alert cooldown is 60 minutes (`Tenant.botFailureAlertedAt`). No per-tenant OpenRouter key exists; revisit only if one noisy tenant starts starving others of the shared real-dollar balance.

**Follow-up:** The social campaign workflow (`n8n-social-campaign-workflow.json`) had the same silent-failure shape: its "Notify Error" node posted to `$env.WEBHOOK_URL`, which this n8n instance never exposes, so a failed post never reached anyone despite `neverError: true` hiding that fact. Fixed by pointing it at a new `POST /api/internal/campaigns/alert-failure`, reusing `notifyTenantOwner` and throttling with the campaign's existing `lastErrorAt` field instead of adding a new column.

## 2026-10-21 — Dev — Bot dates, past hours, product delete and categories

**Decision:** The bot never works out weekdays. `bot/context` sends a 14-day calendar with weekday, date and hours, and the prompt uses it. No appointment is created at a time that already passed, for any creator. Deleting a service removes the row only when no order, review or appointment points to it.

**Lesson:** The model guessed weekdays from a date string and quoted wrong days (Friday 24 for Friday 23; a closed Tuesday that was open). Give the model the calendar computed in code. Also, the web POST had no past-time check; server rules must cover every creator, not just the bot routes.

**Open:** A booking made by the bot on 2026-10-24 22:20 UTC is stored on the wrong day and hour compared with what the customer was told. Check the n8n execution for the `book_appointment` input before moving it. Re-import the workflow and deploy the latest commits for the prompt and context changes to reach production.

## 2026-10-21 — Dev — Bot email for invites, reschedule without name, neverError tools

**Decision:** The bot needs a valid customer email before a new booking, because the email becomes the calendar attendee and Google or Outlook sends the invite. No separate confirmation email exists; the invite is the confirmation. Rescheduling and cancelling never ask for name or email. The five bot tool nodes return errors as data (`neverError`).

**Lesson:** The prompt rule "antes de agendar" was read as applying to reschedule, so the bot asked for the name on every change. Scope prompt rules to the exact tool they concern. A failed tool call that the agent cannot read ends the run, and the customer gets no reply.

**Lesson:** Raw `pg` queries on `timestamp without time zone` columns read values in the machine's timezone, which made the appointment times look shifted. Read times through Prisma, or convert them explicitly, before drawing conclusions. The helper scripts `local-utils/check-appointment-times.ts`, `check-busy-periods.ts`, `check-day-slots.ts` and `check-calendar-text.ts` print times with the clinic clock.

**Open:** Re-import `local-utils/n8n-chat-workflow-v2.json` into n8n; the email rule, the reschedule rule and the tool changes live in the workflow. Deploy the latest commit so `bot/book` returns `email_required` and `bot/context` returns `calendarText`. Retest a new booking, a reschedule and a slot conflict.

## 2026-10-23 — Dev — Appointment reminders with confirmation and auto-release

**Decision:** One reminder per visit (day before or same day, owner's time). A visit is released when the customer has not replied SI by the deadline, which the owner sets in hours before the visit. Each reminder is charged $0.0085 (Meta's Mexico utility rate) so owners get used to per-message pricing before the move to Meta. Owner-facing and customer-facing text is translated through i18n; each business picks its message language (`messageLanguage`). A visit booked after its reminder time counts as confirmed and is never released.

**Lesson:** The reminder time and the release deadline can overlap for same-day reminders, so the planner must treat a visit with no time left to answer as plain-reminder only. Owners must not see braces or variable names: placeholders are plain labels in square brackets, read from the translation files, and the server accepts the label of every language.

**Lesson:** Writing Spanish text with `node -e` in the shell is unsafe: backticks inside the text run as commands and quotes break the file. Use the edit tool or a quoted heredoc for any text that contains code formatting.

**Open:** Re-import `n8n/workflows/n8n-chat-workflow-v2.json` in n8n (the reminders workflow is already re-imported), deploy, then test: a reminder reaches a real phone, a "sí" confirms, silence releases the visit (calendar event removed, slot free, cancellation sent), "Liberar ahora" works from the Confirmaciones tab, and an English business gets English messages. Verify the Meta rate on Meta's rate card before raising the price.

## 2026-10-23 — Dev — Minimal UI pass on tenant screens

**Decision:** Audit with `local-utils/minimal-ui/audit.js`: all auto rules at 0. The 15 remaining `shadow-lg` matches are modal and dropdown overlays, which the spec keeps. Fixed the calendar's hardcoded light-only colors (dark mode now uses `.dark` variants) and removed its uppercase column headers. The dashboard rating card icon circle is neutral now; the star stays yellow as a rating cue. Semantic status colors (paid, active, error, Facebook/Instagram brand) were left as they are.

**Open:** Chart grid lines (`stroke="#f0f0f0"` in SalesChart, AppointmentsChart, ProductsChart, CampaignMetrics) stay light in dark mode. Visual check at 375 px and with a non-default primary color is still pending.

## 2026-10-26 — Dev — Owner name and business location

**Decision:** Any vertical can have a physical place, so location is optional behind a "physical location" switch; the address is required only when it is on, and turning it off clears it. The address is chosen with Google Places search through our own server endpoints (the key never reaches the browser; per-IP limiter on the public routes). If search fails, a typed address is accepted so sign-up never blocks. The map link is built on read from the place id or coordinates, never stored. The storefront shows address, owner and "Cómo llegar"; the bot gets both in `bot/context`.

**Lesson:** Shell tools can collapse a double backslash. When a script must write the two characters backslash and n (the prompt stores line breaks that way), build them with `String.fromCharCode(92) + "n"`.

**Done:** The six columns on `tenants` were added with `prisma db execute`. **Open:** Set `GOOGLE_MAPS_API_KEY` (Places API (New) enabled), deploy, re-import `local-utils/n8n-chat-workflow-v2.json`, and test with a real key. Until the key is set, the address field falls back to typed text.

## 2026-10-26 — Dev — Vertical profile: tools, history labels and prompts per business type

**Decision:** One pure module (`src/lib/vertical-profile.ts`) decides what each vertical gets: orders, service-first catalog, the customer group name (patients, pets, travelers, customers), pets, and the Newy AI tool set. Sidebar, storefront, assistant, chat route and history screens read from it instead of comparing the vertical name. The chat route refuses tool calls outside the vertical's set on the server, not only through the prompt.

**Lesson:** Every verticals check used `=== "HEALTH"`, so VETERINARY and TOURISM were treated as stores in most screens. A single profile table prevents that drift.

**Open:** Pets (a `Pet` table and `Appointment.petId`) are approved but not built: they need two additive live DB changes and your OK. Until then a vet's history groups by the owner's phone. The triage page now has a menu link when `isTriageEnabled`.

## 2026-10-26 — Dev — Pets for veterinary and pet-care businesses

**Decision:** A real `Pet` table keyed by the owner's phone key, with a nullable `petId` on each appointment. Only `VETERINARY` and `PET_CARE` require a pet name; other verticals ignore it. The pet row is created inside the booking transaction, after the slot check, so a taken slot leaves no pet behind.

**Lesson:** Prisma selects every column of a model, so adding a schema field before its column exists breaks every read of that table. The DDL ran first, then the schema, then the client.

**Lesson:** Live checks read an empty database (no tenants, no users, no appointments) after an earlier check in the same session had read tenant rows. The pet checks did not run. Confirm which database the scripts use before trusting a result.

**Open:** Run `local-utils/check-pets.ts` and `local-utils/check-vertical-profile.ts` on a database with data; test a vet booking on the web and in the bot; re-import `local-utils/n8n-chat-workflow-v2.json`.

## 2026-10-26 — Dev — minimal-ui pass on recently changed screens

**Decision:** The codemod found nothing to change (all auto rules at 0). The 15 `shadow-lg` matches are modal and dropdown overlays, which the spec keeps. The credits badge card no longer tints its background on hover (cards change only the border). The sign-up modal is in `components/marketing` (dark brand), so it is out of scope and was not restyled.

**Open:** Visual check at 375 px and with a different primary color and font in `/admin/apariencia`.

## 2026-10-26 — Dev — Cloudinary root folder renamed to newaigent

**Decision:** The root folder changed from `nutriologas` to `newaigent` in Cloudinary (Admin API rename) and in code. The root is one constant (`src/lib/cloudinary-root.ts`) used by the tenant uploads, sign-up uploads, the banner renderer and the sign-up logo move. The owner agreed to delete the business data and recreate the accounts, so no database URLs were rewritten.

**Lesson:** Renaming a Cloudinary folder changes every public URL inside it. Any URL saved in the database breaks at that moment, so the rename and the data reset have to happen together.

**Open:** Delete the business rows (or the whole test tenant) and recreate them; the old logo and product URLs are invalid until then. Confirm which database the app uses before deleting anything.

## 2026-10-26 — Dev — minimal-ui pass on the storefront About section

**Decision:** Owner, address and directions are label/value rows with thin dividers. The description keeps the owner's own line breaks. The directions link uses neutral text with a tenant-colored underline, so it stays readable on light tenant colors.

**Lesson:** The description is free text. The list items on the About card run together because the owner typed them on one line. Fix it in the source: the owner adds line breaks in the Negocio description field, not in the page.

**Open:** Visual check at 375 px and with a light and a dark tenant primary color.

## 2026-10-26 — Dev — minimal-ui pass on storefront product cards and FAQ

**Decision:** The product name no longer clips because the price column stops squeezing it (`min-w-0`, `shrink-0`). The "Ver servicios" button uses the shared secondary style, because white text on a pale tenant primary is hard to read. The FAQ uses plain borders, medium weight and neutral icons.

**Open:** Visual check at 375 px and with a light and a dark tenant primary color. The product card also appears in the catalog, so check that page too.

## 2026-10-26 — Dev — Sign-up logo uploaded into the tenant folder

**Decision:** The logo is sent with the registration form and uploaded after the business exists, so no file is staged in a shared folder. The public upload route was removed.

**Lesson:** A staged upload before the owner exists always leaves a root-level folder behind. Moving the file afterward is not enough; the upload has to wait for the tenant.

**Open:** Delete the old `newaigent/signups` folder in Cloudinary once no sign-up is pending. Check a real sign-up with a logo in the browser.

## 2026-10-26 — Dev — WhatsApp pairing QR refreshes automatically

**Decision:** The status endpoint refreshes the stored QR from Evolution when it is older than 25 seconds, up to 8 times, then marks it expired and the modal offers a new code. The timing lives in `ConnectedApp.metadata`, so no schema change was needed.

**Lesson:** The poll compared against the stored QR, which was only written at connect time, so an expired code stayed on screen forever. The fix had to refresh on the server, not only on the client.

**Open:** Test with a real phone: wait past 25 seconds and check the code changes; wait past about 3 minutes and check the expired message and the regenerate button.

## 2026-10-26 — Newy AI can read the FAQs

**Done:** Added the `get_faqs` helper tool (tenant-scoped `fAQ` rows, active only, sorted by `sortOrder`) for every vertical, plus a line in the system prompt that sends FAQ questions to it. Checks: `tsc --noEmit` clean, `check-vertical-profile.ts` 19/19.

**Open:** In the chat, ask "cuáles son mis FAQs" on a tenant that has FAQs and confirm it lists them.

## 2026-10-26 — Newy AI tools: data limits and new helpers

**Done:** Removed patient email, visit notes and clinical notes from `get_appointments`; fixed clinic-time dates and times. Added the business, catalog, free-slot, confirmation-count and WhatsApp-count tools. Checks: `tsc --noEmit` clean, `check-vertical-profile.ts` 21/21, `check-newy-tools.ts` 10/10 read-only on the live DB.

**Open:** `get_appointments` with `period` "week" or "month" still uses the server clock through `getPeriodDates`. Test in the chat with a clinic that has appointments today.

## 2026-10-26 — Reminders: late bookings get the confirmation request

**Done:** `planReminder` (`src/lib/reminders.ts`) no longer treats a visit booked after the reminder time as confirmed. If the release deadline is still ahead, the request goes out on the next run and the visit can be released. If no time is left, nothing is sent. Checks: `local-utils/check-reminders.ts` updated with the 17:00 case (booked 12:44, deadline 15:00), `check-reminder-messages.ts` passes, `tsc --noEmit` clean.

**Found, not changed:** (1) A visit at 09:00 with a 2 h deadline and a 09:00 same-day send time has no room to answer, so it gets the plain reminder with no request. The owner should set an earlier send time; decision pending. (2) `POST /api/internal/bot/book` saves visits as status CONFIRMED before the customer answers, and the release check looks only at `customerConfirmedAt`, so an owner-confirmed visit can still be released. Decision pending.

**Open:** Test with a real phone and calendar: book a visit that is 3 hours away and check the request arrives within 15 minutes.

## 2026-10-26 — Reminders timed from the visit (lead hours)

**Done:** Replaced the day-before / same-day mode and fixed send time with `reminderLeadHours` (exact moment before the visit). The release stays `confirmationDeadlineHours` before the visit. Rules in `src/lib/reminders.ts`: a window under 30 minutes counts as confirmed; late bookings are due at once when the window allows an answer. Column added with `prisma db execute` (approved by the user; additive, default 24). Schema, run route, settings API, card, i18n, check scripts and docs updated. Checks: `tsc --noEmit` clean, `check-reminders.ts` and `check-reminder-messages.ts` pass, `check-reminders-dryrun.ts` run against the live database (dry run only, nothing sent).

**Open:** Existing tenants start at 24 hours; set lead and deadline in `/admin/whatsapp` before relying on the new timing. Real-phone test: lead 4 h, deadline 2 h, book a visit 5 h away; the request should arrive within 15 minutes of the 4-hour mark, and the visit should be released at the 2-hour mark without SI. Still pending: bot-booked visits saved as CONFIRMED, and owner confirmation not counting for release.

## 2026-10-26 — Bot introduces itself on first reply

**Done:** Added a prompt rule in `n8n/workflows/n8n-chat-workflow-v2.json` (Bot Agent): on the first reply of a conversation, introduce the business assistant; not again later. `Clean Reply` keeps an introduction ("soy el asistente…") instead of stripping the opening word. The checker passes with 0 problems.

**Open:** Re-import `n8n/workflows/n8n-chat-workflow-v2.json` in n8n and test with a new chat. The workflow file is not in git yet (see the secrets decision).

## 2026-10-26 — Office location in bot bookings and reschedules

**Done:** `bot/book` and `bot/reschedule` return `location` (the office address and map link, or null). The chat workflow prompt adds a "Ubicación:" line to the confirmation when that field has text. Checks: `tsc --noEmit` clean; checker 0 problems.

**Open:** Re-import the chat workflow in n8n and test a booking with an owner who has a physical location. Owner-confirmation and web confirmation messages do not include the location yet (not requested).

## 2026-10-26 — Bot greeting and introduction window

**Done:** `src/lib/greeting.ts` (pure): a plain greeting gets a fixed reply; the bot introduces itself when no message (bot or owner) was written to the contact in the last 12 hours. `bot/context` takes `text`, `customerPhone`, `remoteJid`, `remoteJidAlt` and returns `greetingReply` and `introRequired`. Chat workflow: `Get Bot Context` sends those fields; new `Guard: Greeting Reply` branch writes and sends the reply without calling the agent; the agent prompt takes PRESENTACION from `introRequired` instead of the model's history. Texts in `customerMessages.greetingIntro` / `greetingShort` (es, en). Checks: `local-utils/check-greeting.ts` passes, `tsc --noEmit` clean, checker 0 problems, the prompt renders for both flags.

**Open:** Re-import the chat workflow in n8n and test with a number that has no history, then with the same number after 12 hours (or a test chat). The tenant-editable greeting and the assistant name are for later (decided).

## 2026-10-26 — Reminder timing in half hours (minute columns)

**Done:** Added `tenants.reminderLeadMinutes` (default 1440) and `tenants.confirmationDeadlineMinutes` (default 120) with `prisma db execute` (approved by the user), copying the hour values times 60. Planner, run route, confirmations route, settings API, card and check scripts now use minutes. The card shows hours in half-hour steps and blocks invalid windows with the reason (the earlier error came from a lead of 1 h sent to an API that required 2 h). Checks: `tsc --noEmit` clean; `check-reminders`, `check-reminder-messages`, `check-greeting`, `check-confirmation-words` pass; the dry run sent nothing.

**Found:** Live rows show `reminderSentAt` set for two visits (21:30 UTC), so the production job wrote to this same database. The local count of zero earlier was before those sends.

**Open:** Production must deploy this code before the settings card and the new columns are used there; the hour columns stay as legacy for one release.

## 2026-10-26 — Released visits kept their calendar event

**Found:** `syncCalendarDelete` returned success when there was no usable token, and `cancelAppointment` then cleared the calendar link. A released visit (the 17:00 visit of 26 Oct) has no link now, but its Google event may still exist. Google is connected, so the likely cause is an expired token that did not refresh.

**Done:** `syncCalendarDelete` returns false without a token and keeps the link. The reminders job retries the removal for cancelled visits that still have a link (up to 20 per run) and clears the link only after the event is gone. `tsc --noEmit` clean; dry run sent nothing.

**Open:** Check the 26 Oct 17:00 event in Google Calendar and delete it by hand if it is still there (the link is gone, so the job cannot retry it). Reconnect Google in `/admin/apps` if the token refresh is failing.

## 2026-10-26 — Cost, break-even and pricing analysis

**Done:** `docs/analisis-costos-y-precios.md` (generated by `local-utils/gen-cost-analysis.js`, editable parameters): fixed costs by stage, first customer on free tiers, unit economics per plan (Start $499, Plus $899, Pro $1,499 MXN) with three model scenarios, break-even by customer count, price sensitivity, one-time implementation fee, and a list of what is missing. No code changed.

**Found:** The plans promise things the product does not have yet: conversation counter and per-plan limits (the app meters AI credit in USD), waitlist, attendance reports, contact import. The app charges each reminder separately while the plan includes one per visit. Vercel Hobby does not allow commercial use. The n8n license needs review for a multi-customer service.

**Open:** The t3.small cost screenshot did not arrive (all four attachments were the plans screenshot); AWS public prices were used. Confirm the exchange rate, whether plan prices include IVA, and the Meta and Stripe rates on their official pages.

## 2026-10-29 — Legal texts and paid models for customer data

**Done:** Rewrote the privacy notice and terms (`src/components/legal/legalContent.ts`, es and en, platform and business) so they match the product; added `src/lib/legal-entity.ts` (empty on purpose) and wired the business public data into `/privacidad` and `/terminos`. Moved customer data to paid models: the chat workflow uses `google/gemini-2.5-flash` with `openai/gpt-4o-mini` as fallback; OpenRouter requests send `provider.data_collection: "deny"` (optional zero data retention with `OPENROUTER_REQUIRE_ZDR`); `computeProviderCost` has a per-model price table. Added the privacy consent box to the booking form and the privacy link to the bot introduction. Checks: `tsc --noEmit` clean, `npm run build` compiles, `check-legal-content`, `check-ai-privacy`, `check-greeting` pass, workflow checker 0 problems.

**Open (user actions):**
1. Set `OPENROUTER_MODELS` in Vercel and `.env` with `google/gemini-2.5-flash` first and no `:free` models (the Newy chat still follows the old list until then).
2. In the OpenRouter account, turn on the exclusion of providers that train on data (it also covers n8n, which sends no routing parameters).
3. Re-import `n8n/workflows/n8n-chat-workflow-v2.json` in n8n.
4. Fill `src/lib/legal-entity.ts` (legal name, address, privacy e-mail, retention, jurisdiction) and have a lawyer review the texts before deploying.
5. Test the booking form (box required, health consent) and a first bot message (introduction with the privacy link).

**Not done:** application-level encryption of integration tokens, storing consent evidence (needs a column), retention periods, marketing page claims (for example SLA 99.9 % on Enterprise), final plan prices, triage with OpenAI (review contract).

## 2026-10-29 — Dev — Mexico plan prices on the landing page

Owner confirmed Mexico prices: Start $499, Plus $899, Pro $1,499 MXN per month; setup fee $2,500, $5,500, $9,500 net, one time. United States prices are Stripe estimates (Starter $29/$228 per year, Pro $79/$708 per year); a stray US$1,600 per month price in the Pro Anual Dlls product looks like an error. Landing shows the Mexico plans for Spanish and keeps reading the prices from Stripe (new optional `STRIPE_PRICE_PLUS_MONTHLY` for Plus); the owner updates the Stripe prices. The checkout still uses two plans (STARTER, PRO) and must be reworked before charging Plus separately. Plan features are copied from the owner's screenshot and promise things not built yet (waitlist, attendance reports, contact import, conversation counter).

## 2026-11-06 — Dev — Patient intake and visit modality without a patients table

Decision: a "known patient" is a WhatsApp number that already has an appointment in the business; its name, email and age come from the latest visit and are copied forward on each booking. No new patients table (patients are already derived from appointments by `patientKey`); one can be added later by backfilling from appointments. How a business sees patients is a per-business setting (`Tenant.serviceModes`, default in person only, so nothing changes until the owner changes it). Age is asked in every vertical. The web booking page changed together with the bot, but it does not look a patient up by phone (that would expose name and age to anyone typing a number).

Compatibility: `bot/book` enforces the new rules only when the request carries `intake: "v2"`, so a workflow that was not re-imported keeps working. Rollout order: apply `prisma/sql/21-patient-intake/up.sql`, deploy, then re-import the chat workflow.

Behavior change to know: Google events of in person visits no longer get a Meet link. Meeting link decision: for now the link is created with Google Meet only, through the connected Google calendar. Postponed: a business-entered own link (Zoom or another telehealth tool) and Teams links for Outlook.

**Done (same day):** `prisma/sql/21-patient-intake/up.sql` applied to the real database after a verified `pg_dump` (custom format, kept outside the repo, owner-only). Checked: 4 new columns with the expected types and defaults, both tenants read `IN_PERSON`, 32 appointments and 15 users unchanged, no existing row got new values. Not run: the throwaway-database `migrate diff` check (no test database). Found while testing: the Prisma client reads every tenant column, so running the new code against a database without the migration breaks every tenant lookup (the subdomain falls back to the default page); the database must be migrated before the code runs, as the schema procedure says.

**Done (same day):** the Meet link of an online visit is appended to the reminder, the SI confirmation reply and the owner's confirmation messages (`withMeetingLink`).

**Open:** deploy, re-import the chat workflow, test with a real number, review the new screens in a browser (light and dark, very light and very dark tenant colors).

## 2026-11-06 — Dev — Agenda defaults to today; text color on the tenant color is a theme token

Decision: `/admin/citas` opens on today's appointments (clinic calendar day, not the browser's), with the date scope and the status as two labeled filter rows. The KPI cards and the status counts follow the chosen day, because a count that ignores the list it sits next to reads as a bug; the calendar dots keep covering the month.

Decision: white text on `bg-primary` is not allowed. The theme sets `--on-primary` (white or near-black, whichever contrasts more; `readableTextOn` in `src/lib/theme-vars.ts`) and screens use `text-[color:var(--on-primary)]`. For the default green that is dark text. Found by the UI audit: the "Today" chip was about 2:1 on a soft pink tenant color. New shared pieces: `FilterChip`, `RadioOption`, and the `scrollbar-slim` style.

**Open:** about 29 older `bg-primary ... text-white` uses are not swept yet (apps, pacientes, pedidos, productos, reviews, social-campaign, whatsapp, Pagination, ChatAssistant, CalendarView, Navbar, ProductCard).

## 2026-11-06 — Dev — A visit for someone else is a recommendation, saved under that person's number

Decision: when the bot books for another person (`patientPhone`), the visit is saved under that person's own number (history, reminders and the SI reply go to them) and it is an automatic recommendation: the appointment keeps who booked it (`referredByKey`, `referredByName`). The booker still sees, cancels and reschedules those visits from their chat. Replaces the earlier behavior where such a visit was grouped under the booker's phone. A registered patient confirms all their stored data (name, age, email) once before booking.

Migration `prisma/sql/22-referred-by` applied to the real database after a verified `pg_dump`; additive, with `down.sql`. The throwaway-database check was not run (no test database).

**Open:** deploy, re-import the chat workflow (prompt, `patientPhone` parameter and `list_my_appointments` text changed), test with a real number and a second number.

## 2026-11-09 — Dev — The reminder carries the place; one tag covers address and video link

Decision: the reminder now says where to go. An in-person visit gets the business address with its directions link, an online visit gets its Meet link, placed after the visit details so the request to reply SI stays last. Owners can place it themselves with the tag `[Ubicación]` / `[Location]` (reminder and confirmation texts only; refused in the cancellation text, where there is no place to go to). One tag serves both modalities so a business does not write two texts, and a text that uses it is not given the automatic line a second time. Visits with no modality count as in person.

**Open:** browser check of the settings card, a real send with test visits, `npm run build`. The reply after SI and the Confirmar button in Citas still carry no address. A tag with nothing to show renders empty (a business without an address, or an online visit without a Meet link).

---

## 2026-11-13 — Dev — The owner's name is a required field and an empty tag cannot be saved

Decision: the messages name the doctor (or the owner) with `[Nombre del médico]`, filled from `Tenant.ownerName`. The owner or person in charge is now required on the business page and in the business API. A text that uses an empty owner name or a business without address cannot be saved: the owner sees the field to fill (card and API). Texts already stored with the tag still go out when the field is empty (the tag and its article are removed, so no sentence ends in "con el."), because a message to a customer must not fail for a missing name.

**Open:** the sign-up form still accepts an empty owner name. A text that uses `[Ubicación]` is refused for online-only businesses too, although their visits carry a Meet link. Browser check of the card and the business page, and `npm run build`, were not run.

---

## 2026-11-13 — Dev — Short links on the business subdomain

Decision: customers get `<tenant>.newaigent.com/ubicacion` for the directions and `<tenant>.newaigent.com/online/<code>` for the video call. The location is built from the address the business already has (no new field, no new screen). The video link has one code per appointment and closes one hour after the visit ends. A code is a random 8-character value, unique per business, so one patient cannot open another visit's call by guessing.

**Applied:** migration `26-meet-short-code` on production on 2026-11-13, after a verified backup kept outside the repo (`db-backups/`, owner-only). Verified: nullable text column, unique index, 10 appointments unchanged, `whatsapp_bot_memory` intact. The code that reads it is not yet committed or deployed.

**Open:** visits booked before this change keep the long link. Google's invitation email to the patient still carries the real Meet link. The routes are not checked in a browser yet, and `npm run build` was not run.

## 2026-11-14 — Dev — Visits from the panel, soft delete and the "nearest free times" answer (ticket #103)

- **Who**: the owner and staff create, edit, delete and restore visits. The owner delegates, so staff also sees "Eliminadas" and restores. Staff never overbooks or books outside business hours, also through the API; only the owner can, after a warning (`appointments.overbook`).
- **Delete is soft** (owner: "we need soft delete on this kind of features"): `deletedAt` + `deletedById` + an append-only `appointment_trail`, so a restore never erases who deleted. Every appointment query filters `deletedAt`, enforced by a guard test instead of a hidden Prisma extension. The app never erases a visit; a privacy purge is a separate ticket. The clinical note of a deleted visit stays visible in the history.
- **Restore and reopen**: only before the visit's start time, and never on top of another visit, for every role. After the security review, every return to an active status follows the same rule for a future visit (a past no-show or attended visit can still be corrected, it holds no slot).
- **Edit**: service, time and patient details; never the phone (it is the patient's identity: history, reminders). Changing the modality or the email replaces the calendar event (new video link, address or guest).
- **Accounts**: a panel visit always belongs to the phone's guest account; a typed email is contact data only (security review: a typo could attach the visit to a stranger's account).
- **New visits** start "Por confirmar" unless the patient confirmed on the call ("El paciente ya confirmó"). No WhatsApp is sent on create, edit, delete or restore; the reminder is always sent.
- **Taken time**: every answer brings the 3 nearest free times (panel, restore, bot). A short hold of offered times is the next ticket.
- **Rejected**: a hard delete with a log line only (loses the visit and its note); linking panel visits to existing accounts by email; a Prisma extension that filters deleted rows automatically (does not cover nested includes or raw SQL, and hides the rule).


---

## 2026-11-18 — Dev — Chats that need a person (HITL): help state lives on the chat

Decisions: (1) the help state (reason, priority, who is in charge, notice times) is columns of `WhatsAppChat`, not a separate table: one query lists the chats and orders them by an index; the cost is no history, a log table can come later. (2) The person in charge is assigned to the chat, not to a patient: a patient is only a grouping of appointments by phone and has no table. (3) Order of notice: assigned assistant, then a queue (fewest open chats, longest without a notice), then the owner, and the owner is also told after a configurable wait. With no assistant able to receive the notice (plan Start has no seats for one) the owner is told at once. (4) The escalation clock rides on the existing 15-minute reminders job: no new n8n schedule, precision 15 minutes, so the setting goes in steps of 15. (5) A reason that hits the whole business (failed send, credits, agent) notifies once per hour like the owner alerts, so an outage does not send one message per chat. (6) The notice to an assistant carries the reason and a link, never the customer's message: it lands on a personal phone. (7) The bot never answers the owner or the staff (`isTeamNumber`): an assistant who replies to a notice on the business number would otherwise get a bot reply. (8) Amber (medium priority) is a status color the minimal-ui checker flags as brand-like; it is kept on purpose because priority needs two distinguishable levels besides red, always with an icon and text.

## 2026-11-18 — Dev — Assignment notices and the assignee who cannot be reached

The owner's assignment of a WhatsApp chat that needs a person now notifies the assistant at once in the panel (a toast on any admin screen, with the customer's name, the reason and what to do). If nobody takes the chat 15 minutes later, a WhatsApp notice follows. Reason: the in-app notice is the first signal a person sees while working; WhatsApp is the fallback for someone who is not in the panel. The 15 minutes match the job run, so there is no separate clock.

An assistant who cannot receive WhatsApp (no number, inactive, or a failed send) is never replaced silently by the queue: the owner is told and the chat stays with that assistant. Reason: the owner's choice must not be overwritten without anyone knowing.

Meta migration: every notice goes through `sendWhatsAppMessage` as plain text. Under the official API a notice outside the 24-hour window needs an approved template, the same as the reminders. The notice texts in `src/lib/help-notice.ts` stay the single source.

---

## 2026-11-18 — Dev — Shared form controls, not local ones

A dropdown and number fields were written with local class constants, which broke the look of the rest of the settings cards, and a cleared number field saved 0 and then showed "01". The project already has the shared `input` and `select.input` classes (`src/app/globals.css`), and now a `NumberField` component. Lesson: before writing a form control, read the shared classes and the nearest card. The rule is in `CLAUDE.md` under "Form controls".

---

## 2026-11-18 — Dev — Design checks before closing a UI change

Ran `node local-utils/minimal-ui/theme-colors.js`, `node local-utils/minimal-ui/audit.js` and the impeccable detector on every touched screen. Fixed the FAILs of the touched files (brand-green status colors, gray text on a tinted background, white text on the primary color). Left for a decision: the default theme colors in `src/app/admin/layout.tsx` (`#16a34a` and related) are the platform fallback for businesses without a theme, and changing them changes their look. The toast's `shadow-lg` stays: a floating notice counts as an overlay under the audit rule.

## 2026-11-18 — Dev — Restart the demo server after a schema change

The demo server on port 3100 keeps the Prisma client it loaded when it started. After `prisma generate` with a new column (`helpAssignedAt`), assigning a chat from the screen answered "The conversation could not be updated", while the same write worked in a script. Fix: restart the demo server (port 3100 only, never 3000). Check: a sign-in and the assign request answer 200. Rule for demo work: after changing `schema.prisma` and regenerating, restart the demo server before testing a screen.

---

## 2026-11-18 — Dev — Google connection asks only for calendar.events

Decision: the Google Calendar connection requests `calendar.events`, `userinfo.email` and `userinfo.profile`. `gmail.send` and `spreadsheets.readonly` are removed: nothing in the app calls Sheets, and Gmail was used only by `calendar/create-event`. The calendar list is no longer read (it needs a permission we no longer ask for); the primary calendar is read and the owner e-mail comes from `userinfo`.

Why: the consent screen showed "app not verified" with a limit of 100 users because the app asked for restricted and sensitive scopes without approval. `gmail.send` is restricted and would need an extra security assessment; `calendar.events` is the only sensitive scope the product needs.

Consequences: accounts with several calendars see only the primary one; the confirmation e-mail of `calendar/create-event` stops (the route logs the error and still succeeds); accounts already connected must connect again to get the new permissions. Verification of `calendar.events` is pending in the Google Auth Platform console (justification, demonstration video, developer identity).

Lesson: the consent screen's "Acceso a los datos" list was empty while the code asked for five scopes. Keep the list in the console equal to the scopes in the start route.

---

## 2026-11-18 — Dev — Keep gmail.send and request it properly (reverses the scope cut)

Decision: the Google connection keeps `gmail.send`, because `calendar/create-event` sends the confirmation e-mail with it. `spreadsheets.readonly` stays removed (no code uses Sheets). The earlier entry of the same day ("calendar.events only") is reversed for `gmail.send` only.

Why: a WhatsApp message in place of the e-mail was a workaround that hid the permission problem instead of solving it. The permission the product really uses is `gmail.send`, so it is requested and justified, and its verification is done with Google.

Consequences: the consent screen keeps "app not verified" until Google approves `calendar.events` and `gmail.send` (restricted: security assessment, longer than the sensitive review). Until then the 100-user limit applies. The rest of the earlier consequences stand (primary calendar only; accounts connected before the change reconnect).

Lesson: a workaround that removes a feature to avoid a review is a patch. Ask first which permission the feature needs, then request it correctly.

---

## 2026-11-18 — Dev — Correction: gmail.send is sensitive, not restricted; the final scope list

Correction of the two entries above: Google's Gmail API page lists `gmail.send` as a **sensitive** scope. The restricted ones are `gmail.readonly`, `gmail.compose`, `gmail.modify`, `gmail.metadata`, `gmail.insert`, the `gmail.settings.*` scopes and `https://mail.google.com/`. Restricted scopes need the security assessment; sensitive ones need only Google's review. The earlier entries said the opposite and are kept as history.

Decision: the connection asks for `calendar.events`, `calendar.calendarlist.readonly`, `gmail.send`, `userinfo.email` and `userinfo.profile`, and nothing else. The calendar list is read again, because `calendarList.list` does not accept `calendar.events`: without `calendar.calendarlist.readonly` the readers fell back to the primary calendar, silently. `spreadsheets.readonly` stays removed.

Consequences: accounts connected before this change read only the primary calendar until they connect again. The consent screen needs the review of three sensitive scopes, with one justification and one demonstration per scope.

## 2026-11-20 — Anti-ban core: one send path, policy, circuit breaker (branch feat/whatsapp-antiban-core)

Decision: every outbound WhatsApp message goes through one service with a pure policy and pure delivery rules. Kill switches and risk states stop every purpose; opt-out blocks in both modes; consent is measured in SHADOW and blocked in ENFORCE; a missing setup is retried, never counted as an attempt; a timeout after the request left is UNKNOWN and is never resent blindly; a logout or forbidden on close is a possible restriction that pauses the instance until a person reviews it.

Why: a ban is the most expensive failure for the business, and the preventable causes are known (bursts, loops, cold messages, retries after unknown outcomes, sending on a logged-out session). The safeguards reduce that risk. They are not a guarantee, and no text in the product says they are.

Consequences: the migrations 31 (outbox) and 32 (risk) are not in production. The code that uses them must not be deployed before them. The n8n header secret, the chat workflow and a drain job for held messages are still open. Privacy text: opt-out only, not consent, until ENFORCE is on.

## 2026-11-24 — Claude — Disconnecting WhatsApp removes the Evolution instance, and the row goes only after Evolution confirms (branch fix/whatsapp-disconnect-evolution)

Decision: disconnect calls Evolution first (logout with the instance token, best effort; then delete with the global key). The `connected_apps` row is deleted only when the removal is confirmed (`removed`, or a 404 meaning it is already gone). Any other failure keeps the row and the button shows an error.

Why: the row holds the instance token. Deleting it before Evolution confirms would leave a live instance with no way to reach it from the app, and the business could not retry. Keeping the row on failure makes the action repeatable.

Consequences: a disconnect that cannot reach Evolution (timeout, 5xx, or no `EVOLUTION_API_URL` / `EVOLUTION_API_KEY` in the environment) fails on purpose. The endpoints and the key each call uses come from third-party docs, because the official Evolution v2 reference was not reachable on 2026-11-24; they must be checked on a test instance before a real disconnect is tested. With two lines in one business, a failure on the second leaves the first row in place; a retry finds the first instance already gone and passes.

## 2026-11-24 — Claude — The WhatsApp disconnect is two steps, not one long request (branch fix/whatsapp-disconnect-diagnostics)

Decision: the logout is sent at once and the removal waits for Evolution to report the session closed, checked from the screen every 3 seconds for at most 2 minutes. The row carries the mark `disconnecting` in `waStatus` (no schema change). Nothing resumes the wait when the screen is opened again.

Why: Evolution answers the logout with 200 and closes the session seconds or minutes later (2026-11-24, `doctorgcenter`); a single request that waits would be cut by the serverless time limit, and the owner would see an error for a removal that did happen. The owner asked for no automatic resume.

Consequences: a disconnect interrupted by a full page reload stays marked until the owner presses disconnect again. A background sweep would finish it without the owner, and is a separate decision (needs an approved scheduler: n8n or a Vercel cron). A failed delete keeps the row and its token so the owner can retry; a logout that gets no answer does not start the disconnect.

## 2026-12-07 — Claude — A person handles an item by a field of the item, not by vertical or category (branch feat/item-staff-handoff)

Decision: `Product.botHandling` is chosen per item (copyable to a category), applies to the bot and the website, and never to the panel. The server enforces it (no price for `STAFF_ONLY`, `needs_staff` on booking tools, hand-off raised by the server); the name match only acts when exactly one flagged item is named. The team books the visit; the bot still moves or cancels it.

Why: health businesses asked for it, and the same need exists in other verticals. It is a property of the item. Turning `requiresBooking` off would also stop the team from booking it. A prompt instruction alone has failed before, so the rules that matter live in the server.

Consequences: synonyms are left to the model; category rules that new items inherit, and letting the assistant authorize the bot to book, are later work.

## 2026-12-07 — Claude — The category batch is removed for now (branch feat/item-staff-handoff)

Decision: the "apply to the whole category" checkbox and its API field are removed. The handling is set per item only.

Why: the owner does not need it yet, and I built it from the plan without confirming it. The earlier entry of this same day describes it and is kept as it was written.

Consequences: a category with many items is set one by one until the owner asks for the batch again.

## 2026-12-16 — Claude — Confirmation is stored as facts; the visit status is left as it is (branch feat/appointment-confirmation-state)

Decision: `status` keeps meaning "the time is taken" (the bot still books `CONFIRMED`). Whether the customer confirmed is read in one place, `src/lib/confirmation-state.ts`, from `customerConfirmedAt`, `confirmationRequestedAt` and `autoReleasedAt`; a release also needs `confirmationDeadlineAt`, the deadline the customer was told.

Why: the status, `reminderSentAt` and the current settings were each read as "confirmed" or "asked". Changing the status the bot writes would have touched availability, the counters and the n8n flow.

Consequences: a new screen or counter must not read `status === "CONFIRMED"` as a confirmation. Visits asked before the SQL get no deadline, so they are never released automatically. An unconfirmed future visit booked by the bot still offers Atendida and No vino.

## 2026-12-17 — Claude — The history is written where the app sends, not where the provider echoes (branch fix/record-sent-messages-in-chat)

Decision: every delivered `TRANSACTIONAL` message is written into the chat from `sendOutbound` (one place), not by each caller and not by waiting for the provider's copy through `whatsapp/sync`.

Why: the provider does not send its copy of a message sent through the API to the sync workflow, so the history had a hole for every automatic message. One caller at a time would miss the next one. Writing under the provider's own id keeps the sync echo rule working: it reads the message as already stored and does not pause the bot.

Consequences: a new send path gets the history for free if its purpose is `TRANSACTIONAL`. The bot's and the panel's replies keep their own writers, so they are not duplicated.

## 2026-12-17 — Every patient message is customizable; the thank-you is transactional

Decision: nine texts, edited in their own tab; the request to confirm is separate from the deadline sentence and from the cancellation notice; the thank-you after "Atendida" is off by default, sent once as TRANSACTIONAL (needs consent, held in quiet hours), skipped within a future active visit or after 24 h.

Why: a business's own wording must win everywhere the patient reads the business; a thank-you that invites to book again is useful but must never read as marketing or reach someone who opted out.

Consequences: a saved confirmation text that carries the deadline stays a whole message (compatibility). SQL 42 must reach production before the code.

## 2026-12-19 — Claude — A cancelled visit frees its hour; the business picks a cancel color (branch feat/cancel-color-and-whatsapp-dates)

Decision: a Google event does not hold its hour when a visit linked to it is cancelled (native or imported), or when the business chose "Mantener con color" and the event has exactly that color with no active visit linked. The setting lives in the Google connection's metadata, admin only, and starts at "Eliminar del calendario".

Why: the owner wants "cancelled = free hour" for every visit, and a way to keep cancelled events visible in the calendar without blocking the bot. This reverses the owner's rule of 2026-11-30 for cancelled imported visits, whose event held the hour.

Consequences: in every business, from this commit, a cancelled imported visit's hour is free for the bot and the panel. A hand-painted event in the cancel color frees its hour (the window says so, and counts them before saving). The rule reads the primary calendar only: the same color on another calendar still blocks. If the visits cannot be read, nothing is freed.

## 2026-12-19 — Claude — Cancelling follows the setting, for imported visits too (branch feat/cancel-color-and-whatsapp-dates)

Decision: cancelling deletes or paints the visit's Google event per the business's setting, native and imported. An imported event is always written with `sendUpdates=none`; a native one keeps `all`, and in "Mantener con color" the patient leaves its guests. Reopen undoes the paint and invites a native visit's patient again; an imported visit whose event was deleted reopens with no event. Three changes to the approved plan, answered by the owner on 2026-12-19: the event is looked for on the primary calendar only (the import reads only `primary`); the 15-minute clean-up never retries imported visits; the patient is invited again on reopen.

Why: "cancelled = free hour, and the calendar shows it" for every visit, without telling a business's own guests about its events. The clean-up would otherwise delete, right after release, the events of imported visits cancelled in the two days before.

Consequences: from release, cancelling an imported visit in any business deletes its Google event (default "Eliminar"); it used to stay. An imported event moved by hand to another calendar answers "gone" on the primary one: the link is cleared and that event is left where it is (the bot reads only the primary calendar, so it does not block the bot; the agenda shows it as "En tu calendario"). A stuck native event older than 48 hours is no longer retried; its hour is free by the same rule.

## 2026-12-19 — Claude — One new-message count per WhatsApp chat, cleared by a person (branch feat/cancel-color-and-whatsapp-dates)

Decision: `WhatsAppChat.unreadCount` counts the customer's new written messages, one count per chat for the whole team. Opening the chat on a visible, focused page clears it, and so does a reply a person writes from the phone or WhatsApp Web; the bot's reply and the app's messages do not. Days and times in the chats screen use the business's time zone.

Why: the owner asked to see, as in WhatsApp, how many messages arrived and when; the assistants answer from WhatsApp Web, so a reply must count as seen. One count per chat needs no SQL; one per person would.

Consequences: when an assistant opens a chat, the badge clears for the doctor too. The count starts at zero on release. The "new" test is the insert itself, so the same message delivered twice counts once.

## 2026-12-19 — Claude — The visits' color in Google; the confirmed color moves aside (branch feat/cancel-color-and-whatsapp-dates, commit 4)

Decision: the admin picks one of Google's colors for the visits the app puts in the calendar, or none (the calendar's own, the default). It is used on every create and on reopen, and an unconfirmed visit returns to it. Q27 is superseded by fb-215: the confirmed color is no longer blocked as a cancel color and there is no clash warning. Instead the confirmed color skips the cancel color and the visits' color and takes the next nearest tone.

Why: in the local test a reopened visit showed the calendar's purple; the owner asked to choose the color. Then the owner saw that a red brand would paint confirmed visits like cancelled ones. Moving the confirmed color removes the clash at its source, for any brand, also after a brand change; a warning only showed it.

Consequences: no SQL (`eventColorId` in the Google connection's metadata). Events already in Google are not repainted. An older visit reopened or unconfirmed after a change of settings takes the current color, on purpose. A hand-painted color is never replaced. Imported events and Outlook are never painted.

## 2026-12-19 — Claude — A sound when a patient writes on WhatsApp (branch feat/cancel-color-and-whatsapp-dates, commit 5)

Decision: the WhatsApp screen rings once when any chat's new-message count rises (a patient's written message), never on load or reload, on by default and muted per computer with a bell. The tone is made by the browser (Web Audio), with no package and no sound file.

Why: the owner asked to hear new messages. The count already ignores reactions, the bot and the team, so rising counts are exactly the patient's messages.

Consequences: it only rings while the WhatsApp screen is open in some tab (ringing anywhere in the panel would need polling from the layout; left to the owner). Browsers keep sound asleep until the first click or key, so the bell says it is waiting until then. Two tabs ring once, best effort.

## 2026-12-19 — Claude — "Ajustes del calendario" saves on selection (branch feat/cancel-color-and-whatsapp-dates, commit 6)

Decision: the window has no Save button; each choice is saved at once, one save at a time, the last choice winning. It asks first ("N eventos de ese color quedarán libres. ¿Usar este color?") only for a new cancel color that events already use, and also when they cannot be counted.

Why: the owner asked for choices to save on their own. A cancel color frees the hours of every event painted with it, so that one choice still asks when it would change something, and never frees hours without a word.

Consequences: no change to the route. Rapid changes of the cancel setting each move `cancelEventModeAt`, which only moves the clean-up floor forward (the safe side).

## 2026-12-19 — Claude — The confirmed color can be chosen (branch feat/cancel-color-and-whatsapp-dates, commit 8)

Decision: "Ajustes del calendario" gets a third row, "Color de confirmadas" (`confirmedColorId` in the Google connection's metadata). Empty by default, which keeps the tone nearest to the brand. The visits', cancel and confirmed colors always differ: the last choice wins and the clashing one moves.

Why: in round 2 the owner chose yellow for the visits and saw a confirmed visit turn purple (the brand's tone). That was by design, but the owner wants to pick it.

Consequences: no SQL. Confirmed events already painted take the new color the next time the app touches them; nothing is repainted in bulk. Outlook is unchanged (it uses categories).

## 2026-12-19 — Claude — A service can be created from the visit form (branch feat/cancel-color-and-whatsapp-dates, commit 14)

Decision: "+ Nuevo servicio" next to the visit form's service field opens a panel from the right (full screen on phones). The owner and the team create a service there with a name, a duration and how the price is stated, fixed, "Desde" or "según valoración" (owner: a business may not know the price before seeing the patient and must not promise one), and the modality when the business offers both; it is chosen in the visit at once and is visible to customers and the WhatsApp assistant from the start. A same name in the business (no case, no accents) is not created again: the panel offers to choose the existing one. It goes through a new narrow route, `POST /api/appointments/services` (permission `appointments.book`), which accepts only those fields and fixes the rest (`src/lib/quick-service.ts`); `POST /api/products` stays ADMIN only. Both routes create the row through `createProductRow` (`src/lib/product-create.ts`).

Why: the owner (19-dic) found it slow to leave a visit half typed to add a missing service in Productos. Answers: owner and team, name + duration + price, always visible, a side panel like "Editar mensaje".

Consequences: no SQL. A team member can publish a priced service without the owner seeing it first, and cannot edit it afterwards (Productos is ADMIN only). Who created it is only in the server log (`[quick-service]` line) until a column exists. The assistant offers it without a description until one is added. 20 per minute per business.

## 2026-12-20 — Claude — A visit's Google event that no longer matches it warns, and its new hour stays busy (#245, branch feat/245-native-event-mismatch)

Decision: for a visit made in the app, linked to Google: D1, a moved event's new hour is busy and the visit keeps its own hour, without going back to the double count of 10-dec (only the exact double is hidden); D2, an event missing from the main calendar warns; D3, the two fixes of imported visits also exist for these visits; D4, Outlook stays out; D5, "Regresar tu calendario" on a native visit tells the guests (`sendUpdates=all`); D6, a gone event offers "Crear el evento de nuevo", pressed only by a person, which reads the old event first and removes the event it made if it loses a race; D7, "Usar la hora de tu calendario" reads the event and writes nothing to Google when it is already there.

Why: the owner (20-dic) saw one visit with two different days, one in the app and one in Google, and the app did not say so. Answers: warn, keep the new hour busy, let a person choose which time stays, never fix by itself.

D8 (same day): "Crear el evento de nuevo" is also offered for an imported visit that is alive, to come and has no event (what cancelling with "Eliminar" leaves). A person presses it; the event is made with no guest, no Google notice and no video; the link is written only while the visit still has none; the visit stays imported. This changes the 18-dic rule that an imported visit never gets a new event; what "Eliminar" does is unchanged.

D10 (2026-12-21, from the round): the phone of a visit, in the panel and in the list card, opens the patient's conversation in the app's WhatsApp panel, in a new tab, instead of WhatsApp Web. It falls back to WhatsApp Web when the patient has no conversation in the app, the person cannot see chats (`whatsapp.chats`), or the business has no WhatsApp connected. Owner's decision inside #245 (the architect recommended a separate ticket).

D9 (same day): the visit panel shows by which means the visit was created, in a "Medio" line beside the visit's data: WhatsApp, Página web, Panel or "Importada de tu calendario". An empty or unknown channel shows no line, never the raw value; a calendar event shows none; a cancelled or deleted visit still shows it. Only the panel (not the list card or the calendar block). Owner's decision inside #245.

Consequences: no SQL. The agenda reads up to 25 events by id per request when linked events are missing from the range. A few seconds after a move the warning may show once. An event moved in Google to a visit's hour no longer hides: it is busy twice only if the hours differ.

## 2026-12-22 — Claude — The WhatsApp chats screen: look, `wa-ui` as a model, no ticks and one width per module (#250, branch feat/250-whatsapp-chat-view)

Decision (owner, 2026-12-22): D1, `wa-ui` is a model to copy from, never a dependency. D2, no delivery or read ticks. D3, one width and one left and right edge for all the tabs of a module: the WhatsApp page leaves the admin cap in its four tabs with `data-admin-wide` read by the admin layout with CSS alone (`has-[...]`), and no tab carries a frame of its own (the earlier choice of keeping two tabs in a 1120 px frame split the module in two and was reverted the same day). D4, the title row never scrolls sideways: "Conectado" is a dot and one word, and the tabs drop whole to a second row when they do not fit. D5, the help strip is one row with its buttons always in view, without "Necesita ayuda:" (the full sentence is in `title`); on a phone priority and wait go on their own line.

Consequences: SQL 46 (five nullable columns) is applied before the merge; `ui-tenant.md` carries the rules; a change to one tab of a module is looked at together with the others.

## 2026-12-23 — Claude — The state color reaches the business's Google, imported visits included (#255, branch feat/appointment-colors-paint)

Decision (owner, plan `colores-cita-espejo` v1.1): D1, an imported visit is painted with the state colors; D2, the upcoming visits are painted once, with a button that counts first; D4, the paint goes over any previous color, a Flamingo put by hand included, and the color it had is kept in `naColorOriginal` and given back; D8, a per-business switch "Pintar también mis citas importadas", off at the start; D9, the button asks before painting. Confirmed by the owner on 2026-12-23: with "Respetar los colores que pongo a mano en Google" on, a hand color on an imported event is respected; off, it is painted over (D4). A confirmation ends only by moving the visit or reopening it. Second decision, same day (v1.2): with the switch on an imported visit follows the table of states like a native one, so when it stops being confirmed it takes the visits' color and `naColorOriginal` stays saved while the switch is on; with "Sin color" as the visits' color, or with the switch off, it gets that color back (none when it is today's cancel color); "Sin color propio" in the panel follows the same rule (the confirmed color when the patient confirmed, else the visits' color). With the switch off the app still takes its own paint away.

Consequences: no SQL. `syncCalendarConfirmed` no longer leaves on an imported Google event (its rules moved to `calendar-confirmed-paint-core.ts`); the panel's move of an imported visit now ends with the color write; `calendar-event-color.ts`, `calendar-cancel-data.ts`, `calendar-cancel-paint.ts` and `calendar-cancel-sync-core.ts` carry small additive changes. New routes `GET`/`POST /api/apps/calendar/repaint`. The code ships for every business with the switch off; nothing is painted until a business turns it on.


## 2026-12-23 — Claude — "Colores de citas" goes back to Apps → Google; D7 reversed (#255, branch fix/255-colors-back-to-apps)

- Trigger (developer, seen in production after #256): the card sat at the end of `/admin/negocio`, under the page's "Guardar Cambios", and saved on every choice. Two ways to save on one screen confused, looked wrong and read worse.
- Decision: D7 reversed by the developer on 2026-12-23: it goes back to Apps → Google, because two ways to save on one screen confuse. The window of the Google card holds everything #256 added (preview, 11 colors, both switches, "Pintar mis citas por venir"); `?cancelSettings=1` opens it and the agenda's icon links there; the business page has nothing of it. The window is titled "Colores de citas", like its button (developer, same day).
- Consequences: `src/lib/business-colors-link.ts` deleted; the "connect Google" and read-only views had no way in (the button is on the Google card only and Apps is ADMIN only) and were removed with their texts (`colorsSection`, `colorsSectionDesc`, `noGoogleText`, `noGoogleLink`, `readOnlyText`); any answer of the settings route but the settings shows the load error. No SQL and no server route changed. The admin frame fix of #257 stays.

## 2026-12-30 — Claude — Handled chats are released; the hand-off message ends there; "inform, then pass" informs (PR #268)

- Trigger (owner): no screen could unassign a chat once handled; the bot asked "anything else?" while paused; the catalog list left out items a person handles.
- Decisions (owner): "Marcar atendido" leaves the chat unassigned, and the owner can change or release an assignee from a chat with no open request. A hand-off that pauses the bot ends the message. Items a person handles are listed, and a named one in "inform, then pass" gets price and description.
- Consequences: the next request of a released contact goes to the queue, not to the same person, and a release has no undo. Only that button releases. No schema change; two prompt lines in n8n.
- Open: the model's replies were not tested. Whether "Marcar atendido" should also drop the messages written during the pause was proposed and not decided.
