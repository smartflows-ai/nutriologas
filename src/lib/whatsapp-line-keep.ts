// src/lib/whatsapp-line-keep.ts
// A disconnected WhatsApp line keeps its connected_apps row (plan whatsapp-reconectar-conservar, part B). Pure, no I/O.
// The instance in the connection is deleted, but the bot's prompt (waContext), its temperature, the line switch and the
// risk state stay on the row, so connecting again (same number or another one) starts with the same setup.
// Tests: tests/whatsapp-keep-config.test.ts.
import type { Prisma } from "@prisma/client";
import { DISCONNECTED } from "@/lib/whatsapp-disconnect-state";
import { isSameWhatsAppNumber } from "@/lib/whatsapp-number";

/** Metadata key: the line's own number before it was cleared, compared once when the business connects again. */
export const PREVIOUS_PHONE_META = "previousPhone";

/** The row's metadata as Prisma writes it. Read from the row (JSON), so its values are already valid JSON. */
type Meta = Prisma.InputJsonObject;

function asMeta(value: unknown): Meta {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Meta) : {};
}

function previousPhoneOf(metadata: unknown): string | null {
  const value = asMeta(metadata)[PREVIOUS_PHONE_META];
  return typeof value === "string" && value ? value : null;
}

function withoutPreviousPhone(metadata: unknown): Meta {
  const { [PREVIOUS_PHONE_META]: _dropped, ...rest } = asMeta(metadata);
  return rest;
}

/** True when the row is kept but its line is gone. Any other status (also a missing one) is not "disconnected". */
export function isLineDisconnected(app: { waStatus: string | null | undefined }): boolean {
  return app.waStatus === DISCONNECTED;
}

export interface ClearedLinePatch {
  accessToken: string;
  waInstanceId: null;
  waInstanceName: null;
  waQrCode: null;
  waPhoneNumber: null;
  waWebhookUrl: null;
  waStatus: typeof DISCONNECTED;
  consecutiveFailures: number;
  lastDisconnectedAt: Date;
  metadata: Meta;
}

/**
 * The row update that replaces deleting it: only the line's own data goes. The metadata keeps nothing of the old
 * connection (QR, webhook marks) except the line's number, so the owner's pause rule can compare it later. A line
 * disconnected again before its new number was known keeps the number still waiting to be compared.
 */
export function clearedLinePatch(line: { waPhoneNumber: string | null; metadata?: unknown }, now: Date): ClearedLinePatch {
  const phone = line.waPhoneNumber || previousPhoneOf(line.metadata);
  return {
    accessToken: "",
    waInstanceId: null,
    waInstanceName: null,
    waQrCode: null,
    waPhoneNumber: null,
    waWebhookUrl: null,
    waStatus: DISCONNECTED,
    consecutiveFailures: 0,
    lastDisconnectedAt: now,
    metadata: phone ? { [PREVIOUS_PHONE_META]: phone } : {},
  };
}

/** What a new connection keeps from the old metadata: only the previous number, until it is compared. */
export function carryPreviousPhone(metadata: unknown): Meta {
  const previous = previousPhoneOf(metadata);
  return previous ? { [PREVIOUS_PHONE_META]: previous } : {};
}

export interface PhoneLearnedPatch {
  metadata: Meta;
  riskState?: "NORMAL";
  statusReason?: null;
  sendingPausedAt?: null;
  consecutiveFailures?: number;
}

/**
 * The owner's rule (P2, 17-dic) when a reconnected line's number becomes known. The same number keeps its pause (a
 * person lifts it); a different number starts clean, because the suspicion was about the old number. Either way the
 * previous number is dropped. Null: nothing to do (no previous number, or the new number is not known yet).
 */
export function phoneLearnedPatch(metadata: unknown, phone: string | null | undefined): PhoneLearnedPatch | null {
  const previous = previousPhoneOf(metadata);
  if (!previous || !phone) return null;
  const rest = withoutPreviousPhone(metadata);
  if (isSameWhatsAppNumber(previous, phone)) return { metadata: rest };
  return { metadata: rest, riskState: "NORMAL", statusReason: null, sendingPausedAt: null, consecutiveFailures: 0 };
}
