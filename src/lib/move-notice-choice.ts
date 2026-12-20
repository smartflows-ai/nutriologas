// src/lib/move-notice-choice.ts
// Ticket #225 (owner, 2026-12-20): a person who moves a visit chooses whether the patient is told by WhatsApp
// (a checkbox, checked on open). Only an explicit `notifyPatient: false` skips the notice: a request without it,
// or with a broken value, behaves as before. Pure and client-safe.

/** The server: send the "moved" notice unless the person unchecked it. */
export function wantsMoveNotice(body: unknown): boolean {
  return !(body && typeof body === "object" && (body as Record<string, unknown>).notifyPatient === false);
}

/** The browser: the request, with `notifyPatient: false` only when the box is unchecked. */
export function withNoticeChoice<T extends Record<string, unknown>>(body: T, notify: boolean): T | (T & { notifyPatient: false }) {
  return notify ? body : { ...body, notifyPatient: false };
}
