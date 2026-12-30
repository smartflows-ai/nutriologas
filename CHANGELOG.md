# Changelog

All notable changes to NewAigent are documented here.

## [Unreleased]

### Fixed
- **WhatsApp Bot: one reply per turn** (branch `fix/bot-un-solo-turno`, not deployed; runbook `docs/deploy/un-solo-turno.md`). A customer who writes in several messages gets one answer that covers all of them. A per-chat lock (`bot_reply_turns`, migration 47) stops two runs from replying at once. The bot's wait is set on the server (`QUIET_SECONDS` 8).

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
