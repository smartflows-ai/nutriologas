/**
 * Which notices of a visit the business wants sent (prisma/sql/42-customer-texts). Pure: the data layer reads the
 * tenant and passes the four flags. A missing flag (an older caller) counts as on, so nothing goes quiet by accident.
 *
 * `confirmed`, `moved` and `cancelled` are the notices the panel triggers. The bot's reply to a patient's own "sí" is
 * an answer to what the patient wrote, not a notice: it is always sent (the chat workflow sends whatever
 * `bot/confirm` returns, so silencing it would need a change there).
 */
export type NoticeKind = "confirmed" | "moved" | "cancelled";

export interface NoticeSwitches {
  confirmedNoticeEnabled?: boolean | null;
  movedNoticeEnabled?: boolean | null;
  cancelledNoticeEnabled?: boolean | null;
}

const FLAG: Record<NoticeKind, keyof NoticeSwitches> = {
  confirmed: "confirmedNoticeEnabled",
  moved: "movedNoticeEnabled",
  cancelled: "cancelledNoticeEnabled",
};

export function noticeEnabled(switches: NoticeSwitches | null | undefined, kind: NoticeKind): boolean {
  return switches?.[FLAG[kind]] !== false;
}

/**
 * Whether the job releases a visit at its deadline: the business asks to confirm AND chose to release. With the
 * release off, the request states no deadline (like "Pedir confirmación") and nothing is cancelled by itself.
 */
export function releasesAtDeadline(t: { confirmationRequired: boolean; autoReleaseEnabled?: boolean | null }): boolean {
  return t.confirmationRequired && t.autoReleaseEnabled !== false;
}
