"use client";
// src/components/chat/EmptyState.tsx
// Before the first question: what needs attention today and the suggested questions.
import { useTranslation } from "@/i18n";
import { ROW_QUESTION, type SuggestionKey, type TodayItem } from "@/lib/assistant/today";
import { CHIP } from "./chip";
import TodayPanel from "./TodayPanel";

interface EmptyStateProps {
  today: TodayItem[] | null;
  suggestions: SuggestionKey[];
  questionText: (key: SuggestionKey) => string;
  onAsk: (text: string) => void;
}

export default function EmptyState({ today, suggestions, questionText, onAsk }: EmptyStateProps) {
  const { t } = useTranslation();
  return (
    <div className="space-y-6">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white">{t.crm.assistant.welcome}</h2>
      {today && <TodayPanel items={today} onAsk={(key) => onAsk(questionText(ROW_QUESTION[key]))} />}
      <div className="flex flex-wrap gap-2">
        {suggestions.map((key) => (
          <button key={key} type="button" onClick={() => onAsk(questionText(key))} className={`${CHIP} text-left`}>
            {questionText(key)}
          </button>
        ))}
      </div>
    </div>
  );
}
