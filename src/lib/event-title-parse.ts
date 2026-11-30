// src/lib/event-title-parse.ts
// Ticket #201: what the import screen pre-fills from an event title. A phone is filled only when the title carries
// exactly ONE number with the shape of a phone; two or more leave it empty for a person to choose. Accepted: 10 digits
// (national), 52 + 10, 521 + 10, with spaces, dots, dashes, parentheses or "+"; any other length is not a phone.
// The phone is normalized with the app's own rule (patientKeyOf). The name is what is left once numbers, dates,
// times and separators are cut out; a person corrects it on the screen. Pure: runs in the browser and the server.
import { patientKeyOf } from "@/lib/patient-key";

export type PhoneFound = { kind: "none" } | { kind: "one"; key: string } | { kind: "many" };

/** A run of digits that may carry separators between them, optionally starting with "+". */
const CANDIDATE = /\+?\d[\d\s().-]*\d/g;

/** Dates and times written in a title ("2026-11-27", "27/11/26", "10:00") are never a phone. */
const DATES_AND_TIMES = /\b\d{4}-\d{1,2}-\d{1,2}\b|\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b|\b\d{1,2}:\d{2}\b/g;

/** Longest run that is still one phone (521 + 10). A longer run may be two numbers glued: a person checks it. */
const MAX_PHONE_DIGITS = 13;

/** Characters that only separate parts of a title. A hyphen inside a word ("María-José") is kept. */
const SEPARATORS = /[|/\\,;:·•()[\]_]+|(?:^|\s)[-–—]+(?=\s|$)/g;

function isPhoneShape(digits: string): boolean {
  return digits.length === 10 || (digits.length === 12 && digits.startsWith("52")) || (digits.length === 13 && digits.startsWith("521"));
}

function phoneKeysIn(text: string): { keys: string[]; unsure: boolean } {
  const matches = text.replace(DATES_AND_TIMES, " | ").match(CANDIDATE) ?? [];
  const unsure = matches.some((match) => match.replace(/\D/g, "").length > MAX_PHONE_DIGITS && /\D/.test(match));
  const keys = matches.flatMap((match) => {
    const digits = match.replace(/\D/g, "");
    const key = isPhoneShape(digits) ? patientKeyOf(digits) : null;
    return key ? [key] : [];
  });
  return { keys: Array.from(new Set(keys)), unsure };
}

export function phoneFromTexts(...texts: Array<string | null | undefined>): PhoneFound {
  const found = texts.map((text) => phoneKeysIn(text ?? ""));
  const keys = Array.from(new Set(found.flatMap((f) => f.keys)));
  if (found.some((f) => f.unsure) || keys.length > 1) return { kind: "many" };
  return keys.length === 1 ? { kind: "one", key: keys[0] } : { kind: "none" };
}

/** The digits of the first number in the text with the shape of a phone, as written (no country rule applied). */
function firstPhoneDigits(text: string): string {
  const match = (text.replace(DATES_AND_TIMES, " | ").match(CANDIDATE) ?? []).find((m) => isPhoneShape(m.replace(/\D/g, "")));
  return match ? match.replace(/\D/g, "") : "";
}

/**
 * The phone cell pre-filled from the title (owner, 30-nov: dial code plus number, like the other forms). A number
 * written with its country code keeps it (52, or 521 for a Mexican mobile); 10 digits take the business's dial code.
 */
export function prefillPhone(digits: string, defaultDial: string): string {
  // The same form as a number typed on screen ("+<dial><digits>"), so an untouched cell compares equal to it.
  if (digits.length === 13 && digits.startsWith("521")) return `+52${digits.slice(3)}`;
  if (digits.length === 12 && digits.startsWith("52")) return `+52${digits.slice(2)}`;
  if (digits.length === 10) return `+${defaultDial}${digits}`;
  return "";
}

export interface ParsedTitle {
  /** What is left of the title once numbers, dates, times and separators are cut out. Empty when nothing is left. */
  readonly name: string;
  /** The one phone the title carries, normalized; null when it has none or more than one. */
  readonly phoneKey: string | null;
  /** True when the title carries two or more numbers: the screen flags the cell for a person to choose. */
  readonly phoneAmbiguous: boolean;
  /** The one number's digits as written (10, 12 or 13); empty with none or more than one. */
  readonly phoneDigits: string;
}

export function parseEventTitle(title: string | null | undefined): ParsedTitle {
  const text = (title ?? "").normalize("NFC");
  const phone = phoneFromTexts(text);
  const name = text
    .replace(DATES_AND_TIMES, " ")
    .replace(CANDIDATE, " ")
    .replace(/\+/g, " ")
    .replace(SEPARATORS, " ")
    .replace(/\s+/g, " ")
    .trim();
  return {
    name,
    phoneKey: phone.kind === "one" ? phone.key : null,
    phoneAmbiguous: phone.kind === "many",
    phoneDigits: phone.kind === "one" ? firstPhoneDigits(text) : "",
  };
}
