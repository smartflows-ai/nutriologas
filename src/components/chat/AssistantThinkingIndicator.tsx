"use client";
// src/components/chat/AssistantThinkingIndicator.tsx
// What the assistant is doing while the person waits: the message moves forward with the time.
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { useTranslation } from "@/i18n";
import { THINKING_STEPS, thinkingStep } from "@/lib/assistant/thinking";

const TICK_MS = 500;

export default function AssistantThinkingIndicator() {
  const { t } = useTranslation();
  const [step, setStep] = useState(0);

  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => setStep(thinkingStep(Date.now() - started)), TICK_MS);
    return () => clearInterval(timer);
  }, []);

  return (
    <div role="status" className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
      <Loader2 size={16} className="shrink-0 animate-spin text-[color:var(--primary-text)]" aria-hidden="true" />
      <span>{t.crm.assistant.chat.thinkingSteps[THINKING_STEPS[step].key]}</span>
      <span className="flex shrink-0 gap-1" aria-hidden="true">
        {THINKING_STEPS.map(({ key }, index) => (
          <span key={key} className={`h-1.5 w-1.5 rounded-full ${index <= step ? "bg-primary" : "bg-gray-200 dark:bg-gray-700"}`} />
        ))}
      </span>
    </div>
  );
}
