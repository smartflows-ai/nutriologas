// The last line of the system prompt. A general "answer in the user's language" was not enough: the prompt and the
// tool results are in Spanish and the model drifted to it. Pure.
import type { AppLocale } from "@/lib/utils";

export function languageRule(locale: AppLocale): string {
  return locale.startsWith("es")
    ? "IDIOMA: responde en español, salvo que el último mensaje del usuario esté escrito en otro idioma."
    : "LANGUAGE: the user's screen is in English. Write the whole reply in English, translating all data (days, months, statuses, headings), unless the user's last message is written in another language.";
}
