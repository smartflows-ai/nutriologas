"use client";
// src/components/admin/whatsapp/HelpSettingsCard.tsx
// How long an assistant has to take a chat that needs help before the owner is told. Saves on its own through
// /api/tenants/help, sending only this field. The check runs every 15 minutes, so the choices go in steps of 15.
import { useEffect, useState } from "react";
import { CircleAlert, LifeBuoy, Loader2 } from "lucide-react";
import { useTranslation } from "@/i18n";
import { useAction } from "@/components/ui/feedback/useAction";
import InlineStatus from "@/components/ui/feedback/InlineStatus";
import { ESCALATION_MAX_MINUTES, ESCALATION_MIN_MINUTES, ESCALATION_STEP_MINUTES } from "@/lib/help-routing";
import NumberField from "@/components/ui/NumberField";

interface HelpSettings {
  helpEscalationMinutes: number;
  assistantCount: number;
}

export default function HelpSettingsCard() {
  const { t } = useTranslation();
  const tx = t.crm.whatsapp.help;
  const [settings, setSettings] = useState<HelpSettings | null>(null);
  const [minutes, setMinutes] = useState<number>(ESCALATION_MIN_MINUTES);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    fetch("/api/tenants/help")
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("load"))))
      .then((data: HelpSettings) => {
        setSettings(data);
        setMinutes(data.helpEscalationMinutes);
      })
      .catch(() => setLoadError(true));
  }, []);

  // "Saved" or the translated error beside the button; the API's error code is thrown as is.
  const save = useAction(async () => {
    const res = await fetch("/api/tenants/help", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ helpEscalationMinutes: minutes }),
    });
    if (!res.ok) throw await res.json().catch(() => ({}));
    setSettings((prev) => (prev ? { ...prev, helpEscalationMinutes: minutes } : prev));
  });

  if (!settings) {
    return loadError ? (
      <p role="alert" className="p-4 rounded-xl bg-[color:var(--feedback-danger-soft)] flex items-center gap-3 text-[color:var(--feedback-danger)] text-sm">
        <CircleAlert size={18} className="shrink-0" aria-hidden="true" />
        <span>{tx.settingsError}</span>
      </p>
    ) : null;
  }

  return (
    <section className="p-6 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 space-y-5">
      <div className="flex items-center gap-2.5 pb-4 border-b border-gray-100 dark:border-gray-800">
        <LifeBuoy size={20} className="text-primary" />
        <div>
          <h2 className="font-semibold text-gray-900 dark:text-white text-base">{tx.settingsTitle}</h2>
          <p className="text-xs text-gray-500 dark:text-gray-400">{tx.settingsBody}</p>
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="help-escalation" className="block text-sm font-medium text-gray-900 dark:text-white">
          {tx.settingsMinutes}
        </label>
        <NumberField
          id="help-escalation"
          value={minutes}
          min={ESCALATION_MIN_MINUTES}
          max={ESCALATION_MAX_MINUTES}
          step={ESCALATION_STEP_MINUTES}
          onCommit={setMinutes}
          className="sm:w-40"
        />
        <p className="text-xs text-gray-500 dark:text-gray-400">{tx.settingsPrecision}</p>
        {settings.assistantCount === 0 && (
          <p className="text-xs text-gray-500 dark:text-gray-400">{tx.settingsNoAssistants}</p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3">
        <button
          type="button"
          onClick={() => void save.run()}
          disabled={save.busy || minutes === settings.helpEscalationMinutes}
          className="btn-primary inline-flex items-center justify-center gap-2 min-h-11 sm:min-h-0 disabled:opacity-50"
        >
          {save.busy && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
          {tx.settingsSave}
        </button>
        <InlineStatus state={save.inline} message={save.error} />
      </div>
    </section>
  );
}
