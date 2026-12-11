// src/components/ui/feedback/feedback-error.ts
// The text a person sees when something fails. A known API error code becomes its translation; a failed network
// request says to check the connection; anything else (an unknown code, a raw server or provider message) becomes
// the generic text. Unlike translateApiError, it never falls back to the raw value (white label: no provider name).
import type { Translations } from "@/i18n/types";

type ErrorTexts = Pick<Translations, "apiErrors" | "feedback">;

function codeOf(err: unknown): string | null {
  if (typeof err === "string") return err;
  if (err && typeof err === "object" && "error" in err && typeof (err as { error: unknown }).error === "string") {
    return (err as { error: string }).error;
  }
  return null;
}

export function feedbackErrorText(t: ErrorTexts, err: unknown): string {
  // fetch() rejects with a TypeError when the request never reached the server.
  if (err instanceof TypeError) return t.feedback.networkError;
  const code = codeOf(err);
  const known = code ? (t.apiErrors as Record<string, string>)[code] : undefined;
  return known ?? t.feedback.genericError;
}
