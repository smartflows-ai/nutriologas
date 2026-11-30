// src/lib/import-phone.ts
// Ticket #201 (owner, 30-nov): the phone of an import row is shown as a dial code plus a local number, like the other
// forms of the app (src/lib/phone.ts), and kept as one full number, so what the server receives does not change.
// Pure and browser-safe.
import { prefillPhone } from "@/lib/event-title-parse";
import { buildFullPhone, splitFullPhone } from "@/lib/phone";

export interface PhoneParts {
  readonly dial: string;
  readonly local: string;
}

/**
 * Splits a full number into dial code and local digits. The dial code the row has chosen wins when the number starts
 * with it, so "+1 521…" stays "+1" and is never read as Mexico; otherwise the longest known code is used.
 */
export function phoneParts(full: string, chosenDial: string): PhoneParts {
  const digits = full.replace(/\D/g, "");
  if (!digits) return { dial: chosenDial, local: "" };
  if (chosenDial && digits.startsWith(chosenDial)) return { dial: chosenDial, local: digits.slice(chosenDial.length) };
  return splitFullPhone(full);
}

const MEXICO_DIAL = "52";

/**
 * Dial code and local digits as one full number ("+<dial><digits>"); nothing typed is no number. With Mexico's code, a
 * pasted number that already carries 52 (12 digits) or 521 (13 digits) keeps only its last 10, by the same rule the
 * title uses (prefillPhone), so the code is never doubled. Other codes get no country rule.
 */
export function joinPhone(dial: string, local: string): string {
  const digits = local.replace(/\D/g, "");
  const carriesCode = (digits.length === 12 && digits.startsWith("52")) || (digits.length === 13 && digits.startsWith("521"));
  if (dial === MEXICO_DIAL && !local.trim().startsWith("+") && carriesCode) return prefillPhone(digits, MEXICO_DIAL);
  return buildFullPhone(dial, local);
}
