// src/lib/customer-text-validation.ts
// The checks a saved customer text must pass, in one place and with no I/O: the settings route runs them on save
// and tests/customer-text-validation.test.ts keeps every rule (the checks that need the database stay in the route).
import { validatePunctuation } from "./reminder-template-rules";
import {
  validateConfirmationTemplate,
  validateDeadlineNotice,
  validateKindTags,
  validateKnownTags,
  validateNoDeadlineTag,
  validateNoLocationTag,
  validateReminderNoConfirmation,
  validateTemplateLength,
} from "./reminder-messages";

export interface CustomerTexts {
  reminderTemplate?: string | null;
  confirmationTemplate?: string | null;
  cancellationTemplate?: string | null;
  greetingTemplate?: string | null;
  deadlineNoticeTemplate?: string | null;
  confirmedTemplate?: string | null;
  movedTemplate?: string | null;
  cancelledTemplate?: string | null;
  completionTemplate?: string | null;
}

const KINDS = [
  ["reminder", "reminderTemplate"],
  ["confirmation", "confirmationTemplate"],
  ["cancellation", "cancellationTemplate"],
  ["greeting", "greetingTemplate"],
  ["deadlineNotice", "deadlineNoticeTemplate"],
  ["confirmed", "confirmedTemplate"],
  ["moved", "movedTemplate"],
  ["cancelled", "cancelledTemplate"],
  ["completion", "completionTemplate"],
] as const;

/** Where the deadline time makes no sense: it only exists in the release notice and in a whole-message confirmation. */
const NO_DEADLINE = ["reminderTemplate", "cancellationTemplate", "confirmedTemplate", "movedTemplate", "cancelledTemplate", "completionTemplate"] as const;
/** A cancelled or finished visit has no place to go to. */
const NO_PLACE = ["cancellationTemplate", "cancelledTemplate", "completionTemplate"] as const;

/** The first error code of the saved texts, or null when every one can be sent. Same order the route always used. */
export function firstCustomerTextProblem(texts: CustomerTexts): string | null {
  const all = KINDS.map(([, field]) => texts[field]).filter((text): text is string => Boolean(text));
  for (const text of all) {
    const problem = validateTemplateLength(text);
    if (problem) return problem;
  }
  for (const text of all) {
    const problem = validateKnownTags(text);
    if (problem) return problem;
  }
  for (const [kind, field] of KINDS) {
    const text = texts[field];
    const problem = text ? validateKindTags(text, kind) : null;
    if (problem) return problem;
  }
  for (const field of NO_DEADLINE) {
    const text = texts[field];
    const problem = text ? validateNoDeadlineTag(text) : null;
    if (problem) return problem;
  }
  for (const field of NO_PLACE) {
    const text = texts[field];
    const problem = text ? validateNoLocationTag(text) : null;
    if (problem) return problem;
  }
  const repeats = texts.reminderTemplate ? validateReminderNoConfirmation(texts.reminderTemplate) : null;
  if (repeats) return repeats;
  // Two periods after a tag read "a.m.." to the customer; checked on save only (not at send time).
  for (const text of all) {
    const problem = validatePunctuation(text);
    if (problem) return problem;
  }
  const confirmation = texts.confirmationTemplate ? validateConfirmationTemplate(texts.confirmationTemplate) : null;
  if (confirmation) return confirmation;
  // The notice that the visit is released must say when.
  return texts.deadlineNoticeTemplate ? validateDeadlineNotice(texts.deadlineNoticeTemplate) : null;
}
