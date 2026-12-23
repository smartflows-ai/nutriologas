// src/lib/calendar-settings-autosave.ts
// "Ajustes del calendario" saves on selection, with no Save button (plan importadas-mover-google §C v11; owner,
// 2026-12-19). Every choice is saved at once, except a new cancel color that events of the next four weeks already use
// (they would turn free) or that could not be counted: then the window asks "¿Usar este color?" first. The last choice
// wins. Pure and browser-safe. v12: the confirmed color is the third; a visits' or cancel color equal to it moves it
// (the last choice wins), and a moved confirmed color never asks (it frees nothing).
//
// Metaphor: a light switch, saved as you flip it; only the switch that would empty some rooms asks first.
import { cancelColorChoices, type CancelColorId, type CancelSetting } from "@/lib/calendar-cancel-mode";
import { confirmedColorChoices } from "@/lib/calendar-event-color";

export interface SavedSettings {
  readonly setting: CancelSetting;
  readonly eventColorId: string | null;
  /** Null: the brand default. */
  readonly confirmedColorId: string | null;
  /** "Respetar los colores que pongo a mano en Google" (plan color-de-cita); missing: off. Never asks: it frees nothing. */
  readonly handColors?: boolean;
  /** "Pintar también mis citas importadas" (plan colores-cita-espejo); missing: off. Never asks: it paints nothing by itself. */
  readonly paintImported?: boolean;
}

export type CountResult = { readonly kind: "count"; readonly count: number } | { readonly kind: "unknown" };

export type SaveDecision = { readonly kind: "save" } | { readonly kind: "ask"; readonly count: number | null };

/** The cancel color offered first that is neither the visits' color nor, when possible, the confirmed one. */
function firstCancelColor(eventColorId: string | null, confirmedColorId: string | null): CancelColorId {
  const choices = cancelColorChoices(eventColorId);
  return choices.find((id) => id !== confirmedColorId) ?? choices[0];
}

/** A chosen confirmed color that now clashes with the visits' or cancel color moves to the first one still offered. */
function withConfirmedAside(next: SavedSettings): SavedSettings {
  const offered = confirmedColorChoices(next.setting, next.eventColorId);
  if (next.confirmedColorId === null || offered.includes(next.confirmedColorId)) return next;
  return { ...next, confirmedColorId: offered[0] ?? null };
}

/** The visits' color chosen; a cancel or confirmed color equal to it moves to the next one offered. */
export function withEventColorChoice(current: SavedSettings, eventColorId: string | null): SavedSettings {
  const clash = current.setting.mode === "keep" && eventColorId !== null && current.setting.colorId === eventColorId;
  return withConfirmedAside({
    ...current,
    setting: clash ? { mode: "keep", colorId: firstCancelColor(eventColorId, current.confirmedColorId) } : current.setting,
    eventColorId,
  });
}

/** Delete, or keep with the first allowed color preselected. */
export function withModeChoice(current: SavedSettings, mode: CancelSetting["mode"]): SavedSettings {
  if (mode === "delete") return { ...current, setting: { mode: "delete" } };
  if (current.setting.mode === "keep") return current;
  const colorId = firstCancelColor(current.eventColorId, current.confirmedColorId);
  return withConfirmedAside({ ...current, setting: { mode: "keep", colorId } });
}

export function withCancelColorChoice(current: SavedSettings, colorId: CancelColorId): SavedSettings {
  return withConfirmedAside({ ...current, setting: { mode: "keep", colorId } });
}

/** The confirmed color chosen (null: the brand default). The window only offers colors that clash with nothing. */
export function withConfirmedColorChoice(current: SavedSettings, confirmedColorId: string | null): SavedSettings {
  return { ...current, confirmedColorId };
}

/** The hand-colors switch flipped (plan color-de-cita): saved at once, like the visits' color. */
export function withHandColorsChoice(current: SavedSettings, on: boolean): SavedSettings {
  return { ...current, handColors: on };
}

/** The imported-visits switch flipped: saved at once. */
export function withPaintImportedChoice(current: SavedSettings, on: boolean): SavedSettings {
  return { ...current, paintImported: on };
}

/** Whether the choice puts a cancel color in use that was not in use before: events of that color would turn free. */
export function needsCount(stored: SavedSettings, next: SavedSettings): boolean {
  if (next.setting.mode !== "keep") return false;
  return stored.setting.mode !== "keep" || stored.setting.colorId !== next.setting.colorId;
}

/** Save at once, or ask first (count null: it could not be counted). */
export function saveDecision(stored: SavedSettings, next: SavedSettings, count: CountResult | null): SaveDecision {
  if (!needsCount(stored, next)) return { kind: "save" };
  if (!count || count.kind === "unknown") return { kind: "ask", count: null };
  return count.count > 0 ? { kind: "ask", count: count.count } : { kind: "save" };
}

/** Only the reply to the latest request repaints the window. */
export function isLatestReply(requestId: number, latestId: number): boolean {
  return requestId === latestId;
}
