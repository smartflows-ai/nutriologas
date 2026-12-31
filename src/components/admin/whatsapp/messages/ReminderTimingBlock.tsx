"use client";
// src/components/admin/whatsapp/messages/ReminderTimingBlock.tsx
// "Cuándo se envían" at the top of "Mensajes personalizados", in the order things happen: whether the visit asks for a
// confirmation, when the request goes out, when an unanswered visit is released, when the reminder goes out, plus the sending rules (quiet hours, strict consent). The timings save on their
// own through PATCH /api/tenants/reminders once the combination is valid and the person has stopped typing for a moment.
// Three changes change what the business sends or cancels right away, so they wait for an explicit "Sí" first: releasing
// unconfirmed visits, the strict consent mode, and an earlier send (more visits fall inside the new window). Only the
// fields that changed are sent.
import { useEffect, useRef, useState } from "react";
import { AlertCircle, BellRing, Check, ChevronDown, Loader2 } from "lucide-react";
import { useTranslation } from "@/i18n";
import { translateApiError } from "@/i18n/validation";
import { fill } from "@/lib/utils";
import { durationText } from "./messages-model";
import NumberField from "@/components/ui/NumberField";
import type { BusinessHours } from "@/lib/business-hours";
import { clockOf, reminderQuietConflict } from "@/lib/reminder-quiet-hours";
import { CONFIRMATION_LEAD_LIMITS, REMINDER_LEAD_LIMITS, timingProblem } from "@/lib/reminder-timing-rules";

/** Below Tailwind's sm: a phone. */
const PHONE_QUERY = "(max-width: 639px)";

export interface TimingSettings {
  remindersEnabled: boolean;
  /** Minutes before the visit at which the reminder goes out. */
  reminderLeadMinutes: number;
  confirmationRequired: boolean;
  /** The reminder before the visit. */
  visitReminderEnabled: boolean;
  /** Minutes before the visit at which the request to confirm goes out. */
  confirmationLeadMinutes: number;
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

type Timing = Pick<TimingSettings, (typeof TIMING_KEYS)[number]>;
type Patch = Partial<TimingSettings>;

// The part of the card a change was made in: what it says back ("Sí", a clash, "saved") appears right there, never at
// the bottom of the column where nobody sees it.
type Slot = "switches" | "request" | "release" | "reminder" | "rules";

const slotOf = (patch: Patch): Slot => {
  if (patch.confirmationLeadMinutes !== undefined) return "request";
  if (patch.autoReleaseEnabled !== undefined || patch.confirmationDeadlineMinutes !== undefined) return "release";
  if (patch.visitReminderEnabled !== undefined || patch.reminderLeadMinutes !== undefined) return "reminder";
  if (patch.remindersEnabled !== undefined || patch.confirmationRequired !== undefined) return "switches";
  return "rules";
};

// A change that waits for a "Sí": what it does, in plain words, to the patients.
type Confirmation = { kind: "release" | "enforce" | "leadUp"; patch: Patch };

// Quiet-hours defaults when the tenant has not set them (same as src/lib/wa-pacing.ts).
const DEFAULT_QUIET_START_HOUR = 21;
const DEFAULT_QUIET_END_HOUR = 8;
const hourOf = (minutes: number | null, fallback: number) => (minutes == null ? fallback : Math.floor(minutes / 60));

// Minutes shown as hours (1.5 = 1 h 30 min) and back.
const toHours = (minutes: number) => minutes / 60;
const toMinutes = (hours: number) => Math.round(hours * 60);
const MINUTES_PER_DAY = 24 * 60;
const inSteps = (minutes: number, limits: { min: number; max: number }) =>
  minutes >= limits.min && minutes <= limits.max && minutes % 30 === 0;

// How long the person may pause before the change is saved.
const SAVE_DELAY_MS = 700;

const TIMING_KEYS = [
  "remindersEnabled", "reminderLeadMinutes", "confirmationRequired", "confirmationLeadMinutes", "autoReleaseEnabled",
  "visitReminderEnabled",
  "confirmationDeadlineMinutes", "messagingPolicyMode", "quietHoursStartMin", "quietHoursEndMin",
] as const;

const pickTiming = (source: TimingSettings): Timing =>
  Object.fromEntries(TIMING_KEYS.map((key) => [key, source[key]])) as Timing;

/** Only the fields whose value differs from what the server has. */
const changedFields = (body: Timing, baseline: Timing): Partial<Timing> =>
  Object.fromEntries(TIMING_KEYS.filter((key) => body[key] !== baseline[key]).map((key) => [key, body[key]])) as Partial<Timing>;

interface Props {
  settings: TimingSettings;
  /** Called with the saved values, so the message bubbles show the new times at once. */
  onSaved: (saved: Partial<Timing>) => void;
}

export default function ReminderTimingBlock({ settings, onSaved }: Props) {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (detailsRef.current && window.matchMedia(PHONE_QUERY).matches) detailsRef.current.open = false;
  }, []);
  const { t } = useTranslation();
  const tx = t.crm.business;
  const cm = t.crm.customMessages;
  // The draft is what the fields show; `baseline` is what the server has.
  const [draft, setDraft] = useState<TimingSettings>(settings);
  const [pending, setPending] = useState<Confirmation | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unit, setUnit] = useState<"hours" | "days">(settings.confirmationLeadMinutes % MINUTES_PER_DAY === 0 ? "days" : "hours");
  const [slot, setSlot] = useState<Slot>("reminder");
  // Brings a question into view when it appears below the fold, without moving a screen where it already shows.
  const revealRef = useRef((node: HTMLDivElement | null) => node?.scrollIntoView({ block: "nearest" }));
  const draftRef = useRef(draft);
  const baselineRef = useRef<Timing>(pickTiming(settings));
  const savingRef = useRef(false);
  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;

  // Same bounds and rules as the API (/api/tenants/reminders, src/lib/reminder-timing-rules.ts): steps of 30 minutes,
  // the request before the reminder, and time to answer before the release.
  const releases = draft.confirmationRequired && draft.autoReleaseEnabled;
  const leadOk =
    (!draft.visitReminderEnabled || inSteps(draft.reminderLeadMinutes, REMINDER_LEAD_LIMITS)) &&
    (!draft.confirmationRequired || inSteps(draft.confirmationLeadMinutes, CONFIRMATION_LEAD_LIMITS));
  const deadlineOk = !releases || inSteps(draft.confirmationDeadlineMinutes, { min: 30, max: 2880 });
  const problem = timingProblem(draft);
  // No message inside the quiet hours (QA 2026-11-20): the same rule the API checks on save.
  const quietFor = (leadMinutes: number) =>
    draft.remindersEnabled && draft.businessHours
      ? reminderQuietConflict(
          draft.businessHours,
          leadMinutes,
          draft.quietHoursStartMin ?? DEFAULT_QUIET_START_HOUR * 60,
          draft.quietHoursEndMin ?? DEFAULT_QUIET_END_HOUR * 60,
        )
      : null;
  const requestQuiet = draft.confirmationRequired ? quietFor(draft.confirmationLeadMinutes) : null;
  const reminderQuiet = draft.visitReminderEnabled ? quietFor(draft.reminderLeadMinutes) : null;
  const quietConflict = requestQuiet ?? reminderQuiet;
  const valid = leadOk && deadlineOk && problem === null && quietConflict === null;

  // Latest values for the save, which runs after a pause and may finish after the person kept editing.
  const validRef = useRef(valid);
  validRef.current = valid;
  draftRef.current = draft;

  // A change that waits for "Sí" does not reach the draft until it is confirmed.
  const update = (patch: Patch) => {
    setSaved(false);
    setError(null);
    setSlot(slotOf(patch));
    const turnsOnRelease = patch.autoReleaseEnabled === true && !draft.autoReleaseEnabled;
    const turnsOnEnforce = patch.messagingPolicyMode === "ENFORCE" && draft.messagingPolicyMode !== "ENFORCE";
    // "Later reminder" kept its name: a longer lead means an earlier send of either message.
    const laterReminder =
      (patch.reminderLeadMinutes ?? 0) > draft.reminderLeadMinutes ||
      (patch.confirmationLeadMinutes ?? 0) > draft.confirmationLeadMinutes;
    if (turnsOnRelease || turnsOnEnforce || laterReminder) {
      setPending({ kind: turnsOnRelease ? "release" : turnsOnEnforce ? "enforce" : "leadUp", patch });
      return;
    }
    // A later value that needs no "Sí" replaces the one that was waiting.
    setPending(null);
    setDraft((current) => ({ ...current, ...patch }));
  };

  const confirmPending = () => {
    if (!pending) return;
    setDraft((current) => ({ ...current, ...pending.patch }));
    setPending(null);
  };

  // Saves the draft when it is valid, nothing waits for "Sí", and it differs from the server. Never runs two saves at
  // once: a change made during a save is saved after it. A failed save is not retried by itself; the next change tries.
  const persist = async () => {
    if (savingRef.current || !validRef.current) return;
    const body = pickTiming(draftRef.current);
    const patch = changedFields(body, baselineRef.current);
    if (Object.keys(patch).length === 0) return;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/tenants/reminders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(translateApiError(t, data.error) || tx.reminderLoadError);
      }
      baselineRef.current = { ...baselineRef.current, ...patch };
      onSavedRef.current(patch);
      setSaved(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : tx.reminderLoadError);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
    const rest = changedFields(pickTiming(draftRef.current), baselineRef.current);
    if (Object.keys(rest).length > 0 && validRef.current) void persist();
  };

  const persistRef = useRef(persist);
  persistRef.current = persist;

  // One save per pause: every change restarts the timer, so typing "24" saves 24 once, not 2 and then 24.
  const draftKey = JSON.stringify(pickTiming(draft));
  useEffect(() => {
    const timer = setTimeout(() => {
      void persistRef.current();
    }, SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [draftKey]);

  // Time the customer has between the request and the release.
  const windowMinutes = draft.confirmationLeadMinutes - draft.confirmationDeadlineMinutes;
  const windowText = windowMinutes >= 60 ? fill(tx.reminderWindowLine, { hours: toHours(windowMinutes) }) : tx.reminderWindowShort;

  // One line that says what the block does, so a closed block still tells the story.
  const summary = !draft.remindersEnabled
    ? cm.summaryOff
    : [
        draft.confirmationRequired ? fill(cm.summaryRequest, { time: durationText(draft.confirmationLeadMinutes, cm) }) : cm.summaryNoConfirm,
        releases ? fill(cm.summaryRelease, { time: durationText(draft.confirmationDeadlineMinutes, cm) }) : null,
        draft.visitReminderEnabled ? fill(cm.summaryReminder, { time: durationText(draft.reminderLeadMinutes, cm) }) : cm.summaryNoReminder,
      ]
        .filter(Boolean)
        .join(" · ");

  // Days only while the value is a whole number of days.
  const shownLead = pending?.patch.confirmationLeadMinutes ?? draft.confirmationLeadMinutes;
  const shownUnit = unit === "days" && shownLead % MINUTES_PER_DAY === 0 ? "days" : "hours";
  const unitMinutes = shownUnit === "days" ? MINUTES_PER_DAY : 60;
  const changeUnit = (next: "hours" | "days") => {
    setUnit(next);
    if (next === "hours") return;
    const days = Math.min(7, Math.max(1, Math.round(draft.confirmationLeadMinutes / MINUTES_PER_DAY)));
    if (days * MINUTES_PER_DAY !== draft.confirmationLeadMinutes) update({ confirmationLeadMinutes: days * MINUTES_PER_DAY });
  };
  const errorBox = "flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300";

  const confirmText = pending
    ? pending.kind === "release"
      ? cm.confirmRelease
      : pending.kind === "enforce"
        ? cm.confirmEnforce
        : cm.confirmLeadUp
    : null;

  const errorRow = (message: string) => (
    <div role="alert" className={errorBox}>
      <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );

  // Everything the card says about a change, under the control that was changed.
  const feedback = (at: Slot) => {
    if (slot !== at) return null;
    return (
      <div className="space-y-3 empty:hidden" aria-live="polite">
        {pending && confirmText && (
          <div ref={revealRef.current} role="alert" className="space-y-3 rounded-xl border border-primary/40 bg-gray-50 p-4 dark:bg-gray-900">
            <p className="text-sm text-gray-900 dark:text-white">{confirmText}</p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={confirmPending}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-[color:var(--on-primary)] transition-all hover:bg-primary/90"
              >
                <Check size={16} aria-hidden="true" />
                {cm.confirmYes}
              </button>
              <button
                type="button"
                onClick={() => setPending(null)}
                className="rounded-xl px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                {cm.confirmNo}
              </button>
            </div>
          </div>
        )}
        {(problem === "window" || !deadlineOk) && errorRow(tx.reminderWindowInvalid)}
        {problem === "order" && errorRow(tx.reminderOrderInvalid)}
        {quietConflict &&
          errorRow(
            fill(requestQuiet ? tx.requestQuietConflict : tx.reminderQuietConflict, {
              visit: clockOf(quietConflict.visitMin),
              reminder: clockOf(quietConflict.reminderMin),
            }),
          )}
        {error && errorRow(error)}
        {(saving || saved) && (
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-700 dark:text-gray-300">
            {saving ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Check size={14} className="text-primary" aria-hidden="true" />}
            {saving ? cm.saving : cm.timingSaved}
          </p>
        )}
      </div>
    );
  };

  // Flat, like the message sections below it: no card and no own divider; the next section heading draws the line.
  // Phones first (owner, 2026-12-19): closed when it opens on a phone, so the messages are in view sooner; one tap
  // opens it. Open everywhere else. The server renders it open; the phone check runs once in the browser.
  return (
    <details ref={detailsRef} open className="group">
      <summary className="flex cursor-pointer list-none items-start gap-3 pb-5 min-h-11 [&::-webkit-details-marker]:hidden">
        <BellRing size={20} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
        <span className="min-w-0 flex-1 space-y-1">
          <span className="block text-sm font-semibold text-gray-900 dark:text-white">{cm.timingTitle}</span>
          <span className="block text-xs text-gray-600 dark:text-gray-400">{summary}</span>
        </span>
        <ChevronDown size={18} className="mt-0.5 shrink-0 text-gray-400 transition-transform duration-150 group-open:rotate-180" aria-hidden="true" />
      </summary>

      <div className="space-y-5">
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

        <label className="flex items-center justify-between gap-4">
          <span className="text-sm font-medium text-gray-900 dark:text-white">{tx.confirmationRequiredLabel}</span>
          <input
            type="checkbox"
            checked={draft.remindersEnabled && draft.confirmationRequired}
            disabled={!draft.remindersEnabled}
            onChange={(e) => update({ confirmationRequired: e.target.checked })}
            className="check-themed mt-0 h-5 w-5"
          />
        </label>
        {draft.confirmationRequired && <p className="text-xs text-gray-500 dark:text-gray-400">{tx.confirmationRequiredHint}</p>}
        {feedback("switches")}

        {draft.confirmationRequired && (
          <div className="space-y-1.5">
            <label htmlFor="request-lead" className="block text-sm font-medium text-gray-900 dark:text-white">
              {tx.requestLeadLabel}
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <NumberField
                key={shownUnit}
                id="request-lead"
                value={draft.confirmationLeadMinutes / unitMinutes}
                min={1}
                max={CONFIRMATION_LEAD_LIMITS.max / unitMinutes}
                step={shownUnit === "days" ? 1 : 0.5}
                disabled={!draft.remindersEnabled}
                onCommit={(value) => update({ confirmationLeadMinutes: Math.round(value * unitMinutes) })}
                className="w-20"
              />
              <select
                className="input select-themed w-28"
                aria-label={tx.requestLeadUnit}
                value={shownUnit}
                disabled={!draft.remindersEnabled || pending !== null}
                onChange={(e) => changeUnit(e.target.value === "days" ? "days" : "hours")}
              >
                <option value="hours">{shownLead === 60 ? tx.unitHour : tx.unitHours}</option>
                <option value="days">{shownLead === MINUTES_PER_DAY ? tx.unitDay : tx.unitDays}</option>
              </select>
              <span className="text-sm text-gray-700 dark:text-gray-200">{tx.beforeVisit}</span>
            </div>
            {feedback("request")}
          </div>
        )}

        {draft.confirmationRequired && (
          <label className="flex items-center justify-between gap-4">
            <span className="text-sm font-medium text-gray-900 dark:text-white">{tx.autoReleaseLabel}</span>
            <input
              type="checkbox"
              checked={draft.remindersEnabled && draft.autoReleaseEnabled}
              disabled={!draft.remindersEnabled}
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
              disabled={!draft.remindersEnabled}
              onCommit={(hours) => update({ confirmationDeadlineMinutes: toMinutes(hours) })}
              className="sm:w-40"
            />
            <p className="text-xs text-gray-500 dark:text-gray-400">{windowText}</p>
          </div>
        )}

        {feedback("release")}

        <div className="space-y-3 border-t border-gray-100 pt-4 dark:border-gray-800">
          <label className="flex items-center justify-between gap-4">
            <span className="text-sm font-semibold text-gray-900 dark:text-white">{tx.visitReminderLabel}</span>
            <input
              type="checkbox"
              checked={draft.remindersEnabled && draft.visitReminderEnabled}
              disabled={!draft.remindersEnabled}
              onChange={(e) => update({ visitReminderEnabled: e.target.checked })}
              className="check-themed mt-0 h-5 w-5"
            />
          </label>
          {draft.visitReminderEnabled && (
            <div className="space-y-1.5">
              <label htmlFor="reminder-lead" className="block text-sm font-medium text-gray-900 dark:text-white">
                {tx.reminderLeadLabel}
              </label>
              <NumberField
                id="reminder-lead"
                value={toHours(draft.reminderLeadMinutes)}
                min={0.5}
                max={72}
                step={0.5}
                disabled={!draft.remindersEnabled}
                onCommit={(hours) => update({ reminderLeadMinutes: toMinutes(hours) })}
                className="sm:w-40"
              />
            </div>
          )}
          {feedback("reminder")}
        </div>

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

        {feedback("rules")}
      </div>
    </details>
  );
}
