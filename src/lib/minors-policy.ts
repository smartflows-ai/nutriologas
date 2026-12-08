// src/lib/minors-policy.ts
// Per-business policy for minors when booking (ticket #177). Pure: no I/O, safe in the browser.
// One rule for every door that creates a visit: bot/book, the public /agendar, the panel and the import.

import { isPlausibleFullName } from "@/lib/full-name";

/** Age of majority, the same for every business (owner's decision, 6-dic-2026). */
export const ADULT_AGE = 18;

/** Longest companion name kept; longer text is cut, like the other free-text fields of a visit. */
export const MAX_COMPANION_NAME = 120;

export const MINORS_POLICIES = ["ALLOWED", "WITH_COMPANION", "NOT_SERVED"] as const;
export type MinorsPolicy = (typeof MINORS_POLICIES)[number];

/** The stored policy, or ALLOWED (the default, "as today") for anything unknown. */
export function minorsPolicyOf(value: unknown): MinorsPolicy {
  return MINORS_POLICIES.find((policy) => policy === value) ?? "ALLOWED";
}

export function isMinor(age: number | null): boolean {
  return age !== null && age < ADULT_AGE;
}

/** Companion name with its spaces collapsed; empty or blank text counts as not sent. */
export function cleanCompanionName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim().slice(0, MAX_COMPANION_NAME).trim();
  return text || null;
}

/**
 * Words that describe who comes instead of naming them ("yo lo acompaño", "su mamá", "un familiar"): a pronoun, a
 * family role or a verb of coming. The full-name rule (#113) accepts any two name-like words, so the companion also
 * passes this list (owner, 7-dic: P8). Compared without accents and in lowercase. It is a list, not a closed rule:
 * short words that are also names or surnames somewhere ("Ella", "Lo", "Le", "Su", "Mi", "Tu", "My", "Ira", "El") are
 * left out on purpose, so a real name is never refused; a phrase made only of those words still passes. Family words
 * that are also rare names or surnames ("Papa", "Tia", "Primo") stay (owner, 7-dic). The list holds on every door, the
 * panel and the import included (owner, 8-dic): such a person is written another way or left empty.
 */
const NOT_A_COMPANION_NAME: ReadonlySet<string> = new Set([
  "yo", "mis", "sus", "tus", "les", "ellos", "ellas", "usted", "nosotros", "mismo", "misma", "con", "alguien",
  "servidor", "familiar", "mama", "mami", "papa", "papi", "madre", "padre", "tia", "tio", "abuela", "abuelo", "abue",
  "hermana", "hermano", "prima", "primo", "esposa", "esposo", "tutor", "tutora", "acompano", "acompana",
  "acompanara", "acompanante", "voy", "va", "vamos", "vengo", "viene", "llevo", "lleva", "adulto", "adulta", "persona",
  "his", "myself", "mom", "dad", "mother", "father", "aunt", "uncle", "grandma", "grandpa", "sister", "brother",
]);

function plainWord(word: string): string {
  return word.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[.,;:!?]+$/, "");
}

/** A first name and a surname, and not a phrase about who comes. */
export function isPlausibleCompanionName(name: string): boolean {
  return isPlausibleFullName(name) && !name.split(" ").some((word) => NOT_A_COMPANION_NAME.has(plainWord(word)));
}

export interface MinorsInput {
  policy: MinorsPolicy;
  /** The age that counts: the one sent, or the stored one when none was sent. */
  age: number | null;
  companionName?: unknown;
}

export type MinorsDecision =
  | { kind: "book"; companionName: string | null }
  | { kind: "age_required" }
  | { kind: "companion_required" }
  | { kind: "companion_full_name_required" }
  | { kind: "not_served" };

/**
 * What a booking door does. ALLOWED books as today. Under the other two policies an unknown age is asked first;
 * an adult books as today; a minor needs a companion with first name and surname (WITH_COMPANION) or is not
 * served (NOT_SERVED). The companion is returned only when it is kept: a minor under WITH_COMPANION.
 */
export function decideMinors(input: MinorsInput): MinorsDecision {
  const { policy, age } = input;
  if (policy === "ALLOWED") return { kind: "book", companionName: null };
  if (age === null) return { kind: "age_required" };
  if (!isMinor(age)) return { kind: "book", companionName: null };
  if (policy === "NOT_SERVED") return { kind: "not_served" };
  const companionName = cleanCompanionName(input.companionName);
  if (companionName === null) return { kind: "companion_required" };
  if (!isPlausibleCompanionName(companionName)) return { kind: "companion_full_name_required" };
  return { kind: "book", companionName };
}

export type PanelMinorsNotice = "age_unknown" | "companion_missing" | "minor_not_served";

/** The panel and the import warn and never block: the notice to show, or null when there is nothing to say. */
export function panelMinorsNotice(input: MinorsInput): PanelMinorsNotice | null {
  const { policy, age } = input;
  if (policy === "ALLOWED") return null;
  if (age === null) return "age_unknown";
  if (!isMinor(age)) return null;
  if (policy === "NOT_SERVED") return "minor_not_served";
  return cleanCompanionName(input.companionName) === null ? "companion_missing" : null;
}

/** The companion a visit keeps: only for a minor under WITH_COMPANION, otherwise none. */
export function storedCompanionName(input: MinorsInput): string | null {
  if (input.policy !== "WITH_COMPANION" || !isMinor(input.age)) return null;
  return cleanCompanionName(input.companionName);
}

/**
 * The panel and the import (owner, 8-dic): a companion that would be kept must be a first name and a surname. Only
 * what `storedCompanionName` keeps is checked; a text another policy or an adult would drop is ignored, as before.
 */
export function isRefusedCompanion(input: MinorsInput): boolean {
  const kept = storedCompanionName(input);
  return kept !== null && !isPlausibleCompanionName(kept);
}

/** The agenda label "edad sin registrar": only when the business has a policy and the visit has no age. */
export function showsAgeUnknown(policy: MinorsPolicy, age: number | null): boolean {
  return policy !== "ALLOWED" && age === null;
}

/** The general minors line in a reminder or confirmation: WITH_COMPANION and a visit without age. */
export function needsGeneralMinorsLine(policy: MinorsPolicy, age: number | null): boolean {
  return policy === "WITH_COMPANION" && age === null;
}

/** Coded API errors of the public booking, one per decision that does not book (translated by t.apiErrors). */
export type MinorsWebError = "age_required" | "companion_required" | "companion_full_name_required" | "minors_not_served";

export function minorsWebError(decision: MinorsDecision): MinorsWebError | null {
  switch (decision.kind) {
    case "book":
      return null;
    case "age_required":
      return "age_required";
    case "companion_required":
      return "companion_required";
    case "companion_full_name_required":
      return "companion_full_name_required";
    case "not_served":
      return "minors_not_served";
  }
}

/**
 * The visit as the public booking answers it, without the companion's name: a third person's data that the
 * customer already has (#67 keeps the rest of the row as it is; this only makes sure it does not get worse).
 */
export function omitCompanion<T extends { companionName?: unknown }>(visit: T): Omit<T, "companionName"> {
  const { companionName: _companionName, ...rest } = visit;
  return rest;
}
