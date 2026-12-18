"use client";
// src/components/admin/whatsapp/messages/ReminderTimingBlock.tsx
// "Cuándo se envían" at the top of "Mensajes personalizados": when the reminder goes out, whether the visit asks for a
// confirmation and when it is released, plus the sending rules (quiet hours, strict consent). It keeps its own draft and
// saves with its own button through PATCH /api/tenants/reminders, sending only these fields. The message switches of the
// tab save on their own; this block is the only place with a Save button, so the help line above the fields says so.
import { useState } from "react";
import { AlertCircle, BellRing, Check, Loader2 } from "lucide-react";
import { useTranslation } from "@/i18n";
import { translateApiError } from "@/i18n/validation";
import { fill } from "@/lib/utils";
import NumberField from "@/components/ui/NumberField";
import type { BusinessHours } from "@/lib/business-hours";
import { clockOf, reminderQuietConflict } from "@/lib/reminder-quiet-hours";

export interface TimingSettings {
  remindersEnabled: boolean;
  /** Minutes before the visit at which the reminder goes out. */
  reminderLeadMinutes: number;
  confirmationRequired: boolean;
  /** Release the visit at the deadline. Off: no deadline is stated and nothing is cancelled by itself. */
  autoReleaseEnabled: boolean;
  /** Minutes before the visit at which an unconfirmed visit is released. */
  confirmationDeadlineMinutes: number;
  messagingPolicyMode: "SHADOW" | "ENFORCE";
  quietHoursStartMin: number | null;
  quietHoursEndMin: number | null;
  /** The weekly hours (read-only here): used to check reminders against quiet hours. */
  businessHours?: BusinessHours;
}

// Quiet-hours defaults when the tenant has not set them (same as src/lib/wa-pacing.ts).
const DEFAULT_QUIET_START_HOUR = 21;
const DEFAULT_QUIET_END_HOUR = 8;
const hourOf = (minutes: number | null, fallback: number) => (minutes == null ? fallback : Math.floor(minutes / 60));

// Minutes shown as hours (1.5 = 1 h 30 min) and back.
const toHours = (minutes: number) => minutes / 60;
const toMinutes = (hours: number) => Math.round(hours * 60);

const TIMING_KEYS = [
  "remindersEnabled", "reminderLeadMinutes", "confirmationRequired", "autoReleaseEnabled",
  "confirmationDeadlineMinutes", "messagingPolicyMode", "quietHoursStartMin", "quietHoursEndMin",
] as const;

const pickTiming = (source: TimingSettings) => Object.fromEntries(TIMING_KEYS.map((key) => [key, source[key]])) as Pick<TimingSettings, (typeof TIMING_KEYS)[number]>;

interface Props {
  settings: TimingSettings;
  /** Called with the saved values, so the message bubbles show the new times at once. */
  onSaved: (saved: Pick<TimingSettings, (typeof TIMING_KEYS)[number]>) => void;
}

export default function ReminderTimingBlock({ settings, onSaved }: Props) {
  const { t } = useTranslation();
  const tx = t.crm.business;
  const cm = t.crm.customMessages;
  // The draft is what the fields show; `baseline` is what the server has. Saving makes them equal again.
  const [draft, setDraft] = useState<TimingSettings>(settings);
  const [baseline, setBaseline] = useState(() => pickTiming(settings));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (patch: Partial<TimingSettings>) => {
    setSaved(false);
    setError(null);
    setDraft((current) => ({ ...current, ...patch }));
  };

  const dirty = JSON.stringify(pickTiming(draft)) !== JSON.stringify(baseline);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const body = pickTiming(draft);
      const res = await fetch("/api/tenants/reminders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(translateApiError(t, data.error) || tx.reminderLoadError);
      }
      setBaseline(body);
      onSaved(body);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : tx.reminderLoadError);
    } finally {
      setSaving(false);
    }
  };

  // Same bounds as the API (/api/tenants/reminders): lead 1 to 72 h, deadline 30 min to 48 h, in steps of 30 min,
  // and the deadline always earlier than the reminder.
  const leadOk = draft.reminderLeadMinutes >= 60 && draft.reminderLeadMinutes <= 4320 && draft.reminderLeadMinutes % 30 === 0;
  const deadlineOk =
    draft.confirmationDeadlineMinutes >= 30 && draft.confirmationDeadlineMinutes <= 2880 && draft.confirmationDeadlineMinutes % 30 === 0;
  // No reminder inside the quiet hours (QA 2026-11-20): the same rule the API checks on save.
  const quietConflict =
    draft.remindersEnabled && draft.businessHours
      ? reminderQuietConflict(
          draft.businessHours,
          draft.reminderLeadMinutes,
          draft.quietHoursStartMin ?? DEFAULT_QUIET_START_HOUR * 60,
          draft.quietHoursEndMin ?? DEFAULT_QUIET_END_HOUR * 60,
        )
      : null;
  // With the release off no deadline is stated, so only the lead has to be valid.
  const releases = draft.confirmationRequired && draft.autoReleaseEnabled;
  const windowOk = !releases || (deadlineOk && draft.confirmationDeadlineMinutes < draft.reminderLeadMinutes);
  const valid = leadOk && windowOk && quietConflict === null;

  // Time the customer has between the reminder and the release.
  const windowMinutes = draft.reminderLeadMinutes - draft.confirmationDeadlineMinutes;
  const windowText = windowMinutes >= 60 ? fill(tx.reminderWindowLine, { hours: toHours(windowMinutes) }) : tx.reminderWindowShort;

  // One line that says what the block does, so a closed block still tells the story.
  const summary = !draft.remindersEnabled
    ? cm.summaryOff
    : [
        fill(cm.summaryOn, { hours: toHours(draft.reminderLeadMinutes) }),
        draft.confirmationRequired ? cm.summaryConfirm : cm.summaryNoConfirm,
        releases ? fill(cm.summaryRelease, { hours: toHours(draft.confirmationDeadlineMinutes) }) : null,
      ]
        .filter(Boolean)
        .join(" · ");

  const panelBorder = "rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900";

  return (
    <details open className={`${panelBorder} group`}>
      <summary className="flex cursor-pointer list-none items-start gap-3 p-5 [&::-webkit-details-marker]:hidden">
        <BellRing size={20} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
        <span className="min-w-0 flex-1 space-y-1">
          <span className="block text-sm font-semibold text-gray-900 dark:text-white">{cm.timingTitle}</span>
          <span className="block text-xs text-gray-600 dark:text-gray-400">{summary}</span>
        </span>
      </summary>

      <div className="space-y-5 border-t border-gray-100 p-5 dark:border-gray-800">
        <p className="text-xs text-gray-500 dark:text-gray-400">{cm.timingHelp}</p>

        <label className="flex items-center justify-between gap-4">
          <span className="text-sm font-medium text-gray-900 dark:text-white">{tx.reminderEnabledLabel}</span>
          <input
            type="checkbox"
            checked={draft.remindersEnabled}
            onChange={(e) => update({ remindersEnabled: e.target.checked })}
            className="check-themed mt-0 h-5 w-5"
          />
        </label>

        <div className="space-y-1.5">
          <label htmlFor="reminder-lead" className="block text-sm font-medium text-gray-900 dark:text-white">
            {tx.reminderLeadLabel}
          </label>
          <NumberField
            id="reminder-lead"
            value={toHours(draft.reminderLeadMinutes)}
            min={1}
            max={72}
            step={0.5}
            disabled={!draft.remindersEnabled}
            onCommit={(hours) => update({ reminderLeadMinutes: toMinutes(hours) })}
            className="sm:w-40"
          />
        </div>

        <label className="flex items-center justify-between gap-4">
          <span className="text-sm font-medium text-gray-900 dark:text-white">{tx.confirmationRequiredLabel}</span>
          <input
            type="checkbox"
            checked={draft.confirmationRequired}
            disabled={!draft.remindersEnabled}
            onChange={(e) => update({ confirmationRequired: e.target.checked })}
            className="check-themed mt-0 h-5 w-5"
          />
        </label>
        {draft.confirmationRequired && <p className="text-xs text-gray-500 dark:text-gray-400">{tx.confirmationRequiredHint}</p>}

        {draft.confirmationRequired && (
          <label className="flex items-center justify-between gap-4">
            <span className="text-sm font-medium text-gray-900 dark:text-white">{tx.autoReleaseLabel}</span>
            <input
              type="checkbox"
              checked={draft.autoReleaseEnabled}
              onChange={(e) => update({ autoReleaseEnabled: e.target.checked })}
              className="check-themed mt-0 h-5 w-5"
            />
          </label>
        )}
        {draft.confirmationRequired && !draft.autoReleaseEnabled && (
          <p className="text-xs text-gray-500 dark:text-gray-400">{tx.autoReleaseOffHint}</p>
        )}

        {releases && (
          <div className="space-y-1.5">
            <p className="text-xs text-gray-500 dark:text-gray-400">{tx.autoReleaseHint}</p>
            <label htmlFor="reminder-deadline" className="block text-sm font-medium text-gray-900 dark:text-white">
              {tx.deadlineHoursLabel}
            </label>
            <NumberField
              id="reminder-deadline"
              value={toHours(draft.confirmationDeadlineMinutes)}
              min={0.5}
              max={48}
              step={0.5}
              onCommit={(hours) => update({ confirmationDeadlineMinutes: toMinutes(hours) })}
              className="sm:w-40"
            />
            <p className="text-xs text-gray-500 dark:text-gray-400">{windowText}</p>
          </div>
        )}

        {!windowOk && releases && (
          <div className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            <AlertCircle size={16} className="shrink-0" />
            <span>{tx.reminderWindowInvalid}</span>
          </div>
        )}

        <div className="space-y-4 border-t border-gray-100 pt-4 dark:border-gray-800">
          <div className="space-y-1.5">
            <p className="text-sm font-medium text-gray-900 dark:text-white">{tx.quietHoursLabel}</p>
            <p className="text-xs text-gray-500 dark:text-gray-400">{tx.quietHoursHint}</p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-200">
                {tx.quietHoursFrom}
                <select
                  className="input select-themed w-24"
                  value={hourOf(draft.quietHoursStartMin, DEFAULT_QUIET_START_HOUR)}
                  onChange={(e) => update({ quietHoursStartMin: Number(e.target.value) * 60 })}
                >
                  {Array.from({ length: 24 }, (_, h) => (
                    <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-200">
                {tx.quietHoursTo}
                <select
                  className="input select-themed w-24"
                  value={hourOf(draft.quietHoursEndMin, DEFAULT_QUIET_END_HOUR)}
                  onChange={(e) => update({ quietHoursEndMin: Number(e.target.value) * 60 })}
                >
                  {Array.from({ length: 24 }, (_, h) => (
                    <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {quietConflict && (
            <div role="alert" className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
              <AlertCircle size={16} className="mt-0.5 shrink-0" />
              <span>{fill(tx.reminderQuietConflict, { visit: clockOf(quietConflict.visitMin), reminder: clockOf(quietConflict.reminderMin) })}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="flex items-center justify-between gap-4">
              <span className="text-sm font-medium text-gray-900 dark:text-white">{tx.strictConsentLabel}</span>
              <input
                type="checkbox"
                className="check-themed mt-0 h-5 w-5"
                checked={draft.messagingPolicyMode === "ENFORCE"}
                onChange={(e) => update({ messagingPolicyMode: e.target.checked ? "ENFORCE" : "SHADOW" })}
              />
            </label>
            <p className="text-xs text-gray-500 dark:text-gray-400">{tx.strictConsentHint}</p>
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            <AlertCircle size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex items-center justify-between gap-4 pt-2">
          <span className="text-xs font-semibold text-gray-700 dark:text-gray-300" aria-live="polite">
            {saved ? (
              <span className="inline-flex items-center gap-1.5 text-primary">
                <Check size={14} />
                {cm.timingSaved}
              </span>
            ) : dirty ? (
              cm.unsavedChanges
            ) : null}
          </span>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !valid || !dirty}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-[color:var(--on-primary)] transition-all hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
            <span>{cm.saveTiming}</span>
          </button>
        </div>
      </div>
    </details>
  );
}
