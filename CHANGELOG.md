# Changelog

All notable changes to NewAigent are documented here.

## [Unreleased]

### Changed
- **Appointment messages: the request to confirm and the reminder are now two messages**, each at its own time ("When they are sent" lists them in order: confirmation, release, reminder). Businesses that already asked for confirmation keep the request at their old time and get the reminder 2 hours before (or half of that time under 4 hours); visits that already got the single message get nothing more. Each visit that asks for confirmation now uses two sends. The "Ask for confirmation" button sends only the request and, with release on, says when the visit is released and really releases it. With two or more visits to confirm, the assistant asks which one instead of confirming all. Needs `prisma/sql/48-confirmation-lead` before the code; run its `before-revert.sql` before going back.
- **The reminder has its own switch** ("Send a reminder"): a business can ask to confirm and send no reminder. On for everyone, so nothing changes until the owner turns it off.
- **"When they are sent" answers where you touch**: the "Yes" question, a clash of times and "saved" show under the control that was changed (they could be off screen and the change was never saved). The message editor previews the request with the service, date and time the real send adds.
- **The same message cannot leave twice at once**: "Pedir confirmación" pressed while the job was sending the same request sent it a second time. A second caller now waits for the send on its way and takes its result.

### Changed
- **WhatsApp chats: marking a chat handled releases it**. "Marcar atendido" now leaves the chat unassigned, so the next request of that contact goes to the queue instead of the same person. A chat with someone in charge and no open request shows the owner an "Asignar a" row to change or release that person. The assignment notice only speaks of chats that still need help. No schema or n8n change.
- **WhatsApp bot: the hand-off message ends there**. When a request pauses the bot, the answer of `request_human_help` tells the agent not to ask "is there anything else?" or offer help meanwhile, since it will not answer. The chat workflow prompt needs the matching line, pasted in n8n by hand on 2026-12-30 (`n8n/docs/cambios-n8n-2026-12-30-cierre-traspaso-y-catalogo.md`).
- **Items a person handles: "inform, then pass" now informs**. A customer who names one gets its price and description before the line that says a person takes over; "pass without details" is unchanged. The chat prompt also needs a line so the catalog list includes these items, pasted in n8n by hand on 2026-12-30 (`n8n/docs/cambios-n8n-2026-12-30-cierre-traspaso-y-catalogo.md`).

### Changed
- **WhatsApp bot and social campaigns: model change to Gemini 3.8 Flash** (production bot and social campaigns changed in n8n on 2026-12-30; Stage still pending; delivery `n8n/docs/cambios-n8n-2026-12-30-gemini-3-8.md`). Gemini 3.7 Flash (bot) expires on 2027-01-28, and Gemini 2.5 Flash is no longer listed on OpenRouter (Stage bot and social campaigns).
- **Newy AI screen (`/admin/asistente`), redesigned** (PR #265, deployed 2026-12-30; deploy guide `docs/deploy/asistente.md`). Rows of what needs attention today and suggested questions that follow the business type and what it has turned on; flat centred chat; the conversation is kept in the browser tab and cleared on sign-out; full height on phones. The closed phone menu no longer takes focus, and a long business name no longer pushes its close button out.

### Fixed
- **Newy AI answers**: "this week" and "this month" visits look forward; "today" follows the business time zone; busiest hours and cancellations are real figures; low stock counts physical products only; tool calls run even when the model does not mark them; replies with function names, written calls or provider names are asked again or replaced; a model that does not answer is dropped after 30 seconds, or at once if it answers nothing, and the next one is asked; the month summary counts the calendar month and different patients; totals per service and status are computed by the app, sales periods follow the business's calendar and product revenue counts quantities; pending orders are counted apart from the list; signing out from the store also clears the conversation; provider error text no longer reaches the screen; the browser can only send its own and the assistant's text as history. `.env.example` lists paid models for `OPENROUTER_MODELS`.

### Fixed
- **WhatsApp Bot: one reply per turn** (PR #263, deployed; n8n paste not checked; runbook `docs/deploy/un-solo-turno.md`). A customer who writes in several messages gets one answer that covers all of them. A per-chat lock (`bot_reply_turns`, migration 47) stops two runs from replying at once. The bot's wait is set on the server (`QUIET_SECONDS` 8).

### Added
- **WhatsApp: reaction confirms a visit**. A customer's 👍, ✅, 👌 or ❤️ on our confirmation request confirms the waiting visit, with no reply and no bot run (`src/lib/reaction-confirm.ts`).
- **WhatsApp Bot: Message Format Improvement** (pending n8n paste)
  - New `FORMATO DE RESPUESTA` section in Bot Agent system message to enforce consistent, readable WhatsApp message formatting
  - Precedence rule: business text is for tone and content; platform format rules always win
  - Enhanced `Clean Reply` node with format tidying and output guard
  - Tidying: fixes `**x**` → `*x*`, line-start `* ` → `• `, strips `#` headers, normalizes newlines, adds blank lines before closing questions and location lines
  - Output guard: blocks replies containing platform headings (capitals), 40+ char hex strings, UUIDs, internal keys, model identity phrases, and infrastructure names
  - New delivery document: `n8n/docs/cambios-n8n-2026-12-22-formato-respuestas.md` with paste order and verification steps
  - Format tests: 23 test cases covering tidying, guard, idempotency, and synthetic injection scenarios (`tests/n8n-reply-format.test.ts`)

### Changed
- Updated `.claude/rules/newaigent/whatsapp-bot.md` to document Clean Reply's format tidying and guard
- Updated `docs/STATUS.md` with pending delivery status and post-paste verification plan

### Pending
- Paste to live n8n workflow (owner responsibility with backup and rollout steps)
- Read-only verification of saved prompt expression and reply metrics after paste
- Real chat testing on test business with fresh phone number

---

## Format

This changelog follows [Keep a Changelog](https://keepachangelog.com/).

Sections: Added, Changed, Deprecated, Removed, Fixed, Security, Pending.
