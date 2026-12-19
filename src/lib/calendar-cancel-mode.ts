// src/lib/calendar-cancel-mode.ts
// What happens to a cancelled visit's calendar event, chosen per business (plan importadas-mover-google, P12):
// "delete" removes it (the start, as today) or "keep" leaves it painted with one of three Google colors. Stored in the
// Google connection's metadata (ConnectedApp.metadata), no SQL. Pure: no database, no calendar call.
//
// Metaphor: the business picks which marker means "cancelled". From then on, anything in that marker is a free hour.

/** Tomato (red), graphite (grey) and tangerine (orange): the Google palette ids a business can choose from. */
export const CANCEL_COLOR_IDS = ["11", "8", "6"] as const;
export type CancelColorId = (typeof CANCEL_COLOR_IDS)[number];

export type CancelSetting = { readonly mode: "delete" } | { readonly mode: "keep"; readonly colorId: CancelColorId };

export const DELETE_SETTING: CancelSetting = { mode: "delete" };

/** Keys in ConnectedApp.metadata. `cancelEventModeAt` is the floor of the sweeper's locks (P11). */
export const CANCEL_MODE_KEY = "cancelEventMode";
export const CANCEL_COLOR_KEY = "cancelColorId";
export const CANCEL_MODE_AT_KEY = "cancelEventModeAt";

function isCancelColorId(value: unknown): value is CancelColorId {
  return typeof value === "string" && (CANCEL_COLOR_IDS as readonly string[]).includes(value);
}

function objectOf(value: unknown): Readonly<Record<string, unknown>> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** The stored setting. Missing, unknown or incomplete: delete, as today. */
export function cancelSettingOf(metadata: unknown): CancelSetting {
  const meta = objectOf(metadata);
  if (meta[CANCEL_MODE_KEY] !== "keep" || !isCancelColorId(meta[CANCEL_COLOR_KEY])) return DELETE_SETTING;
  return { mode: "keep", colorId: meta[CANCEL_COLOR_KEY] };
}

/** The colors offered: the three, minus the one the business already uses for confirmed visits. */
export function cancelColorChoices(confirmedColorId: string | null): CancelColorId[] {
  return CANCEL_COLOR_IDS.filter((id) => id !== confirmedColorId);
}

/** The brand changed and "confirmed" now uses the cancel color: the screen warns (owner, Q27). Visual only. */
export function cancelColorClash(setting: CancelSetting, confirmedColorId: string | null): boolean {
  return setting.mode === "keep" && setting.colorId === confirmedColorId;
}

export type CancelSettingInput =
  | { readonly ok: true; readonly setting: CancelSetting }
  | { readonly ok: false; readonly error: "invalid_mode" | "invalid_color" | "confirmed_color" };

/** Validates what the settings window sends. The confirmed color is never accepted as the cancel color. */
export function cancelSettingInput(body: unknown, confirmedColorId: string | null): CancelSettingInput {
  const input = objectOf(body);
  if (input.mode === "delete") return { ok: true, setting: DELETE_SETTING };
  if (input.mode !== "keep") return { ok: false, error: "invalid_mode" };
  if (!isCancelColorId(input.colorId)) return { ok: false, error: "invalid_color" };
  if (input.colorId === confirmedColorId) return { ok: false, error: "confirmed_color" };
  return { ok: true, setting: { mode: "keep", colorId: input.colorId } };
}

/** A new metadata object with the setting and its time; every other key is kept. The input is not changed. */
export function withCancelSetting(metadata: unknown, setting: CancelSetting, now: Date): Record<string, unknown> {
  const { [CANCEL_COLOR_KEY]: _color, ...rest } = objectOf(metadata);
  return {
    ...rest,
    [CANCEL_MODE_KEY]: setting.mode,
    ...(setting.mode === "keep" ? { [CANCEL_COLOR_KEY]: setting.colorId } : {}),
    [CANCEL_MODE_AT_KEY]: now.toISOString(),
  };
}

export type CancelSettingsAccess =
  | { readonly ok: true; readonly tenantId: string }
  | { readonly ok: false; readonly status: 401 | 403 };

/** The setting belongs to the business's admin (owner, Q20). tenantId always comes from the session. */
export function cancelSettingsAccess(
  session: { readonly user?: { readonly role?: string; readonly tenantId?: string } } | null,
): CancelSettingsAccess {
  const user = session?.user;
  if (!user?.tenantId) return { ok: false, status: 401 };
  if (user.role !== "ADMIN") return { ok: false, status: 403 };
  return { ok: true, tenantId: user.tenantId };
}

const PREVIEW_WEEKS = 4;
const DAY_MS = 86_400_000;

/** The range the count before saving reads: from now to four weeks ahead. */
export function previewWindow(now: Date): { timeMin: string; timeMax: string } {
  return { timeMin: now.toISOString(), timeMax: new Date(now.getTime() + PREVIEW_WEEKS * 7 * DAY_MS).toISOString() };
}

/** The visit as the cancel action reads it. */
export interface CancelTarget {
  readonly imported: boolean;
  readonly provider: string | null;
  readonly hasEvent: boolean;
}

export type CancelAction =
  | { readonly kind: "none" }
  | { readonly kind: "delete"; readonly sendUpdates: "all" | "none" }
  | { readonly kind: "paint"; readonly colorId: CancelColorId; readonly removePatient: boolean };

const NONE: CancelAction = { kind: "none" };

/**
 * What cancelling (or "No vino") does to the visit's event (P12; owner, Q7 and Q25). An imported event belongs to the
 * business: deleted or painted with sendUpdates=none, its guests kept. "No vino" stays as today. Outlook has no setting:
 * a native event is deleted and an imported one is never touched.
 */
export function cancelActionFor(setting: CancelSetting, visit: CancelTarget, status: "CANCELLED" | "NO_SHOW"): CancelAction {
  if (!visit.hasEvent) return NONE;
  const asToday: CancelAction = visit.imported ? NONE : { kind: "delete", sendUpdates: "all" };
  if (visit.provider !== "GOOGLE" || status === "NO_SHOW") return setting.mode === "keep" && status === "NO_SHOW" ? NONE : asToday;
  if (setting.mode === "delete") return { kind: "delete", sendUpdates: visit.imported ? "none" : "all" };
  return { kind: "paint", colorId: setting.colorId, removePatient: !visit.imported };
}
