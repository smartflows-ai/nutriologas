// src/lib/import-rows.ts
// Ticket #201: the check of one row of the "import from your calendar" table. The same function runs in the browser
// (to mark each cell with its own problem) and in the server, which decides. Date, time and duration are never part
// of a row: the server reads them from the event. Pure and browser-safe: no database, no network.
import { z } from "zod";
import { isPlausibleFullName } from "@/lib/full-name";
import { patientKeyOf } from "@/lib/patient-key";
import { isTeamNumber } from "@/lib/team-numbers";
import { NO_AGE, safeAgeOf, storedAgeFrom, type StoredAge } from "@/lib/age-account";
import { DEFAULT_TIME_ZONE } from "@/lib/clinic-time";
import { isRefusedCompanion, storedCompanionName, type MinorsPolicy } from "@/lib/minors-policy";

/** Rows sent in one request. The screen imports in parts; each part is at most this many rows. */
export const IMPORT_BATCH_MAX = 50;
const NAME_MAX = 120;
const EMAIL_MAX = 254;
/** A phone key is the country code plus the number: at most 15 digits (E.164), at least 10. */
const PHONE_DIGITS_MIN = 10;
const PHONE_DIGITS_MAX = 15;

export type PastStatus = "COMPLETED" | "NO_SHOW";
/** A visit to come enters waiting for the patient's confirmation (#219, D1); a past one as attended or no-show. */
export type ImportStatus = "PENDING" | PastStatus;

/** What a person can write in a row. Every field is text from the screen until it is checked here. */
export interface RowEdits {
  readonly name: string;
  readonly phone: string;
  readonly productId: string;
  /** Past rows only: "attended" (default) or "did not come". Ignored for a future row. */
  readonly status?: PastStatus | null;
  readonly age?: string | number | null;
  readonly email?: string | null;
  /** Adult who comes with a minor (#177), optional. A kept one must be a name, not a phrase (owner, 8-dic). */
  readonly companionName?: string | null;
}

export type RowField = "name" | "phone" | "productId" | "status" | "age" | "email" | "companionName";
export type RowProblemCode =
  | "name_required"
  | "name_not_full"
  | "phone_required"
  | "phone_invalid"
  | "phone_business"
  | "service_required"
  | "service_unknown"
  | "status_invalid"
  | "age_invalid"
  | "email_invalid"
  | "companion_not_full";

export interface RowProblem {
  readonly field: RowField;
  readonly code: RowProblemCode;
}

export interface RowRules {
  /** The business's bookable services. */
  readonly serviceIds: ReadonlySet<string>;
  /** True when the event already happened (its status is chosen); false for a future one (always confirmed). */
  readonly isPast: boolean;
  /** The business's own numbers (profile, connected line, active staff). Only the server knows them. */
  readonly teamNumbers?: readonly (string | null | undefined)[];
  /** The business's minors policy (#177): the companion is kept only under WITH_COMPANION. Missing reads as ALLOWED. */
  readonly minorsPolicy?: MinorsPolicy;
  /** The business's today, for an age or a year of birth (#247). Missing: now, in the default zone. */
  readonly now?: Date;
  readonly zone?: string;
}

export interface CleanRow {
  readonly name: string;
  readonly phoneKey: string;
  readonly productId: string;
  readonly status: ImportStatus;
  /** The lowest age the person can have today (what the minors rule reads); null with no data. */
  readonly age: number | null;
  /** What is stored (#247): an age with the moment it was said, or a birth year, or nothing. */
  readonly ageFacts: StoredAge;
  readonly email: string | null;
  readonly companionName: string | null;
}

export type RowCheck = { ok: true; row: CleanRow } | { ok: false; problems: RowProblem[] };

const emailSchema = z.string().email().max(EMAIL_MAX);

function cleanName(name: string): string {
  return name.normalize("NFC").replace(/\s+/g, " ").trim();
}

function nameProblem(name: string): RowProblemCode | null {
  if (!name) return "name_required";
  return name.length <= NAME_MAX && isPlausibleFullName(name) ? null : "name_not_full";
}

function phoneCheck(phone: string, rules: RowRules): { key: string | null; problem: RowProblemCode | null } {
  if (!phone.trim()) return { key: null, problem: "phone_required" };
  const key = patientKeyOf(phone);
  if (!key || key.length < PHONE_DIGITS_MIN || key.length > PHONE_DIGITS_MAX) return { key: null, problem: "phone_invalid" };
  if (isTeamNumber(key, rules.teamNumbers ?? [])) return { key: null, problem: "phone_business" };
  return { key, problem: null };
}

function serviceProblem(productId: string, rules: RowRules): RowProblemCode | null {
  if (!productId.trim()) return "service_required";
  return rules.serviceIds.has(productId) ? null : "service_unknown";
}

function statusCheck(status: RowEdits["status"], isPast: boolean): { status: ImportStatus | null; problem: RowProblemCode | null } {
  if (!isPast) return { status: "PENDING", problem: null };
  if (status === undefined || status === null) return { status: "COMPLETED", problem: null };
  return status === "COMPLETED" || status === "NO_SHOW" ? { status, problem: null } : { status: null, problem: "status_invalid" };
}

/** The age or year of birth of a row, optional (#247): 0 to 120 is an age, 4 digits a year from 1900 to this year. */
function ageCheck(
  age: RowEdits["age"],
  now: Date,
  zone: string,
): { age: number | null; ageFacts: StoredAge; problem: RowProblemCode | null } {
  const said = storedAgeFrom({ age }, now, zone);
  if (said.kind === "invalid") return { age: null, ageFacts: NO_AGE, problem: "age_invalid" };
  const ageFacts = said.kind === "set" ? said.stored : NO_AGE;
  return { age: safeAgeOf(ageFacts, now, zone), ageFacts, problem: null };
}

function emailCheck(email: RowEdits["email"]): { email: string | null; problem: RowProblemCode | null } {
  const text = (email ?? "").trim();
  if (!text) return { email: null, problem: null };
  return emailSchema.safeParse(text).success ? { email: text.toLowerCase(), problem: null } : { email: null, problem: "email_invalid" };
}

/** Every problem of the row at once (so each cell shows its own), or the cleaned row ready to import. */
export function checkRow(edits: RowEdits, rules: RowRules): RowCheck {
  const name = cleanName(edits.name ?? "");
  const phone = phoneCheck(edits.phone ?? "", rules);
  const status = statusCheck(edits.status, rules.isPast);
  const age = ageCheck(edits.age, rules.now ?? new Date(), rules.zone ?? DEFAULT_TIME_ZONE);
  const email = emailCheck(edits.email);
  const minors = { policy: rules.minorsPolicy ?? "ALLOWED", age: age.age, companionName: edits.companionName } as const;
  const found: (RowProblem | null)[] = [
    problemOf("name", nameProblem(name)),
    problemOf("phone", phone.problem),
    problemOf("productId", serviceProblem(edits.productId ?? "", rules)),
    problemOf("status", status.problem),
    problemOf("age", age.problem),
    problemOf("email", email.problem),
    problemOf("companionName", isRefusedCompanion(minors) ? "companion_not_full" : null),
  ];
  const problems = found.filter((p): p is RowProblem => p !== null);
  if (problems.length > 0 || !phone.key || !status.status) return { ok: false, problems };
  return {
    ok: true,
    row: {
      name,
      phoneKey: phone.key,
      productId: edits.productId,
      status: status.status,
      age: age.age,
      ageFacts: age.ageFacts,
      email: email.email,
      companionName: storedCompanionName(minors),
    },
  };
}

function problemOf(field: RowField, code: RowProblemCode | null): RowProblem | null {
  return code ? { field, code } : null;
}

/** Two names are the same without extra spaces and without case. */
export function sameNameKey(name: string): string {
  return cleanName(name).toLocaleLowerCase("es");
}

/** Rows whose phone also appears with another name: a warning to review (one patient, several visits). */
export function samePhoneOtherName(rows: readonly { eventId: string; phoneKey: string | null; name: string }[]): Set<string> {
  const namesByPhone = new Map<string, Set<string>>();
  rows.forEach((row) => {
    if (!row.phoneKey) return;
    namesByPhone.set(row.phoneKey, new Set([...Array.from(namesByPhone.get(row.phoneKey) ?? []), sameNameKey(row.name)]));
  });
  return new Set(rows.filter((row) => row.phoneKey && (namesByPhone.get(row.phoneKey)?.size ?? 0) > 1).map((row) => row.eventId));
}

/** What the screen read of the event: the server re-reads it and refuses the row if any of these changed. */
const seenSchema = z
  .object({
    updated: z.string().max(64),
    start: z.string().max(64),
    end: z.string().max(64),
  })
  .strict();

const requestRowSchema = z.object({
  eventId: z.string().min(1).max(1024),
  seen: seenSchema,
  name: z.string().max(NAME_MAX * 2),
  phone: z.string().max(40),
  productId: z.string().max(64),
  status: z.enum(["COMPLETED", "NO_SHOW"]).nullable().optional(),
  age: z.union([z.number(), z.string().max(4)]).nullable().optional(),
  email: z.string().max(EMAIL_MAX).nullable().optional(),
  companionName: z.string().max(NAME_MAX * 3).nullable().optional(),
}).strict();

/** One import request: "preview" counts without writing; "import" writes. Never a date, time or business id. */
export const importRequestSchema = z
  .object({
    mode: z.enum(["preview", "import"]),
    rows: z.array(requestRowSchema).min(1).max(IMPORT_BATCH_MAX),
  })
  .strict()
  .refine((body) => new Set(body.rows.map((row) => row.eventId)).size === body.rows.length, { path: ["rows"] });

export type ImportRequest = z.infer<typeof importRequestSchema>;
export type ImportRequestRow = ImportRequest["rows"][number];
