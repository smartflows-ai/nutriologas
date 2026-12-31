// src/lib/confirmation-choice.ts
// A customer with two or more visits to confirm is asked which one, and only what they choose is confirmed: a "yes"
// never confirms (and a silence never releases) a visit they did not point at. Pure: no database, no network.
// The question is not stored anywhere: an answer counts only while our last message to that chat is the question.

export interface ChoiceLabel {
  /** Long date and time of the visit, as written to the customer. */
  readonly date: string;
  readonly time: string;
  readonly service: string;
  /** Pet or person of the visit, only when it tells the visits apart. */
  readonly who?: string | null;
}

export interface ChoiceTexts {
  readonly whichVisitIntro: string;
  readonly whichVisitFooter: string;
  /** The word that confirms all of them, as the footer writes it. */
  readonly whichVisitAllWord: string;
}

const line = (v: ChoiceLabel, i: number): string =>
  `${i + 1}. ${v.date}, ${v.time}: ${v.service}${v.who ? ` (${v.who})` : ""}`;

export function whichVisitQuestion(visits: readonly ChoiceLabel[], texts: ChoiceTexts): string {
  return [texts.whichVisitIntro.replace("{count}", String(visits.length)), visits.map(line).join("\n"), texts.whichVisitFooter].join("\n\n");
}

const flat = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[*_~]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

/** How far after its date the time of the same visit can be written ("lunes, 9 de noviembre a las 10:00 a.m."). */
const TIME_AFTER_DATE = 16;

/** Where the date of `visit` is written with its own time next to it, from `from`; -1 when it is not. */
function positionOf(text: string, visit: ChoiceLabel, from: number): number {
  const date = flat(visit.date);
  const time = flat(visit.time);
  for (let at = text.indexOf(date, from); at >= 0; at = text.indexOf(date, at + 1)) {
    const found = text.indexOf(time, at + date.length);
    if (found >= 0 && found - (at + date.length) <= TIME_AFTER_DATE) return at;
  }
  return -1;
}

/**
 * Whether `message` asks which of exactly these visits. It looks for every date and time, in order, and the "all"
 * word, so a question the assistant retyped with its own words still counts.
 */
export function isQuestionAbout(message: string | null | undefined, visits: readonly ChoiceLabel[], texts: ChoiceTexts): boolean {
  if (!message || visits.length < 2) return false;
  const text = flat(message);
  if (!new RegExp(`\\b${flat(texts.whichVisitAllWord)}\\b`).test(text)) return false;
  let from = 0;
  for (const visit of visits) {
    const at = positionOf(text, visit, from);
    if (at < 0) return false;
    from = at + 1;
  }
  // A list with more visits than these is about something else: its numbers would not match.
  return (text.match(/(^| )\d{1,2}\. /g)?.length ?? 0) <= visits.length;
}

const ALL = /^(todas|todas las citas|ambas|las dos|all|all of them|both)$/;
const ONE = /^(?:(?:la|el|cita|numero|the|number)\s+|#)?(\d{1,2})$/;

/** The visits an answer to the question points at: their positions, or null when it names none. */
export function parseChoice(text: string, count: number): number[] | null {
  const answer = flat(text).replace(/[.!¡,]+$/g, "").replace(/^[¡]+/, "").trim();
  if (ALL.test(answer)) return Array.from({ length: count }, (_, i) => i);
  const number = Number(ONE.exec(answer)?.[1]);
  return number >= 1 && number <= count ? [number - 1] : null;
}
