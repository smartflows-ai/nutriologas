// src/lib/calendar-settings-autosave.ts
// "Ajustes del calendario" saves on selection, with no Save button (plan importadas-mover-google §C v11; owner,
// 2026-12-19). Every choice is saved at once, except a new cancel color that events of the next four weeks already use
// (they would turn free) or that could not be counted: then the window asks "¿Usar este color?" first. The last choice
// wins. Pure and browser-safe.
//
// Metaphor: a light switch, saved as you flip it; only the switch that would empty some rooms asks first.
import { cancelColorChoices, type CancelColorId, type CancelSetting } from "@/lib/calendar-cancel-mode";

export interface SavedSettings {
  readonly setting: CancelSetting;
  readonly eventColorId: string | null;
}

export type CountResult = { readonly kind: "count"; readonly count: number } | { readonly kind: "unknown" };

export type SaveDecision = { readonly kind: "save" } | { readonly kind: "ask"; readonly count: number | null };

/** The cancel color offered first that does not clash with the visits' color. */
function firstCancelColor(eventColorId: string | null): CancelColorId {
  return cancelColorChoices(eventColorId)[0];
}

/** The visits' color chosen; a cancel color equal to it moves to the next one offered. */
export function withEventColorChoice(current: SavedSettings, eventColorId: string | null): SavedSettings {
  const clash = current.setting.mode === "keep" && eventColorId !== null && current.setting.colorId === eventColorId;
  return {
    setting: clash ? { mode: "keep", colorId: firstCancelColor(eventColorId) } : current.setting,
    eventColorId,
  };
}

/** Delete, or keep with the first allowed color preselected. */
export function withModeChoice(current: SavedSettings, mode: CancelSetting["mode"]): SavedSettings {
  if (mode === "delete") return { ...current, setting: { mode: "delete" } };
  if (current.setting.mode === "keep") return current;
  return { ...current, setting: { mode: "keep", colorId: firstCancelColor(current.eventColorId) } };
}

export function withCancelColorChoice(current: SavedSettings, colorId: CancelColorId): SavedSettings {
  return { ...current, setting: { mode: "keep", colorId } };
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
