// src/lib/age-display-text.ts
// Ticket #247: the age line of a visit card, written as the person gave it (never an exact age made from a year).
import { fill } from "@/lib/utils";
import type { AgeDisplay } from "@/lib/age-account";

export interface AgeLineTexts {
  readonly ageYears: string;
  readonly ageBornIn: string;
  readonly ageBornInSame: string;
  readonly ageStated: string;
}

/** The day the age was said, in the business's language ("1 jun 2026"); the key is a business day, `YYYY-MM-DD`. */
function dayLabel(key: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${key}T12:00:00Z`));
}

/** The card's age line, or null when nothing is recorded. */
export function ageLineOf(display: AgeDisplay | null, texts: AgeLineTexts, locale: string): string | null {
  if (display === null) return null;
  if (display.kind === "birthYear") {
    const values = { year: String(display.year), low: String(display.low), high: String(display.high) };
    return fill(display.low === display.high ? texts.ageBornInSame : texts.ageBornIn, values);
  }
  if (display.kind === "stated") return fill(texts.ageStated, { age: String(display.age), date: dayLabel(display.statedOn, locale) });
  return fill(texts.ageYears, { age: String(display.age) });
}
