"use client";
// src/components/admin/whatsapp/messages/MessagesTab.tsx
// The "Mensajes personalizados" tab of /admin/whatsapp: every message the app sends to a customer, in the order they
// receive it, as a bubble with sample data. Nothing to do to keep the defaults; a pencil edits one text at a time in a
// side panel. Each save sends only that text to PATCH /api/tenants/reminders.
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2, PenLine } from "lucide-react";
import { useTranslation } from "@/i18n";
import { translateApiError } from "@/i18n/validation";
import { es } from "@/i18n/es";
import { en } from "@/i18n/en";
import MessageBubble from "./MessageBubble";
import MessageEditor from "./MessageEditor";
import ReminderTimingBlock, { type TimingSettings } from "./ReminderTimingBlock";
import { fill } from "@/lib/utils";
import { durationText,
  SECTION_ORDER, SWITCH_OF, bubbleOf, customizedCount, dimReason, visibleMessages,
  type MessageField, type MessageLanguage, type SectionId, type SwitchField, type Texts,
} from "./messages-model";

interface Settings extends Texts, TimingSettings {
  messageLanguage: MessageLanguage;
  bookingEnabled: boolean;
  usesPets: boolean;
  completionMessageEnabled: boolean;
  confirmedNoticeEnabled: boolean;
  movedNoticeEnabled: boolean;
  cancelledNoticeEnabled: boolean;
  ownerName?: string | null;
  locationReady?: boolean;
}

const SECTION_KEY: Record<SectionId, "sectionBefore" | "sectionConfirmed" | "sectionReminder" | "sectionChange" | "sectionAfter" | "sectionFirst"> = {
  before: "sectionBefore",
  confirmed: "sectionConfirmed",
  reminder: "sectionReminder",
  change: "sectionChange",
  after: "sectionAfter",
  first: "sectionFirst",
};

/** The help line under each notice's switch (the thanks message keeps its own). */
const SWITCH_HELP = {
  completionMessageEnabled: "thanksHelp",
  confirmedNoticeEnabled: "confirmedNoticeHelp",
  movedNoticeEnabled: "movedNoticeHelp",
  cancelledNoticeEnabled: "cancelledNoticeHelp",
} as const;

async function patch(body: Record<string, unknown>): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; code: string | undefined }> {
  const res = await fetch("/api/tenants/reminders", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  return res.ok ? { ok: true, data } : { ok: false, code: data?.error };
}

export default function MessagesTab() {
  const { t } = useTranslation();
  const tx = t.crm.business;
  const cm = t.crm.customMessages;
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [editing, setEditing] = useState<MessageField | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // One switch is saved at a time. A ref, not a state: a state that disables the other switches made all of them blink.
  const toggling = useRef(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
  }, []);

  useEffect(() => {
    fetch("/api/tenants/reminders")
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("load"))))
      .then((data: Settings) => setSettings(data))
      .catch(() => setLoadFailed(true))
      .finally(() => setLoading(false));
  }, []);

  const flash = useCallback((text: string) => {
    setNotice(text);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 3000);
  }, []);

  const closeEditor = useCallback(() => {
    setEditing(null);
    // The focus goes back to the pencil that opened the panel.
    requestAnimationFrame(() => opener.current?.focus());
  }, []);

  if (loading) return <Loader2 size={20} className="animate-spin text-primary" aria-label={cm.saving} />;
  if (!settings) {
    return loadFailed ? (
      <div role="alert" className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 flex items-center gap-3 text-red-700 dark:text-red-300 text-sm">
        <AlertCircle size={18} className="shrink-0" />
        <span>{cm.loadError}</span>
      </div>
    ) : null;
  }

  const flags = {
    bookingEnabled: settings.bookingEnabled,
    remindersEnabled: settings.remindersEnabled,
    releases: settings.confirmationRequired && settings.autoReleaseEnabled,
    asks: settings.confirmationRequired,
    reminds: settings.visitReminderEnabled,
  };
  const shown = visibleMessages(flags);
  const { custom, total } = customizedCount(settings, flags);
  const status = custom === 0 ? cm.statusAllDefault : cm.statusSome.replace("{custom}", String(custom)).replace("{total}", String(total));

  const saveText = async (field: MessageField, value: string | null): Promise<string | null> => {
    const result = await patch({ [field]: value });
    if (!result.ok) return translateApiError(t, result.code) || cm.saveError;
    setSettings((current) => (current ? { ...current, [field]: (result.data[field] as string | null) ?? null } : current));
    flash(cm.saved);
    closeEditor();
    return null;
  };

  const changeLanguage = async (messageLanguage: MessageLanguage) => {
    const previous = settings.messageLanguage;
    setSettings({ ...settings, messageLanguage });
    const result = await patch({ messageLanguage });
    if (!result.ok) {
      setSettings((current) => (current ? { ...current, messageLanguage: previous } : current));
      flash(translateApiError(t, result.code) || cm.saveError);
    }
  };

  const toggleSwitch = async (field: SwitchField, enabled: boolean) => {
    if (toggling.current) return;
    toggling.current = true;
    setSettings({ ...settings, [field]: enabled });
    const result = await patch({ [field]: enabled });
    toggling.current = false;
    if (!result.ok) {
      setSettings((current) => (current ? { ...current, [field]: !enabled } : current));
      flash(translateApiError(t, result.code) || cm.saveError);
      return;
    }
    if (field === "completionMessageEnabled") flash(enabled ? cm.thanksOn : cm.thanksOff);
    else flash(enabled ? cm.noticeOn : cm.noticeOff);
  };

  const language = settings.messageLanguage;

  return (
    // Wide screens (owner, 2026-12-19, /impeccable): two columns, the settings on the left and the messages on the right
    // in the order the customer receives them, each scrolling on its own. Phones: one column, settings first.
    <section className="space-y-4 sm:space-y-6 lg:h-full lg:flex lg:flex-col lg:space-y-0 lg:gap-6">
      <div className="flex items-start gap-2.5 shrink-0">
        <PenLine size={20} className="text-primary shrink-0 mt-0.5" aria-hidden="true" />
        <div className="min-w-0">
          <h2 className="font-semibold text-gray-900 dark:text-white text-base">{cm.title}</h2>
          <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400">{cm.subtitle}</p>
        </div>
      </div>

      <div className="grid gap-4 sm:gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:flex-1 lg:min-h-0 items-start">
      <aside className="p-4 sm:p-5 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 space-y-6 min-w-0 lg:max-h-full lg:overflow-y-auto scrollbar-slim">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 min-w-0 flex-1 basis-60">
          <p role="status" className="text-sm font-medium text-gray-900 dark:text-white">{status}</p>
          <p className="text-xs text-gray-500 dark:text-gray-400">{tx.messageLanguageHint}</p>
        </div>
        <div className="space-y-1">
          <label htmlFor="messages-language" className="block text-xs font-medium text-gray-700 dark:text-gray-300">
            {tx.messageLanguageLabel}
          </label>
          <select
            id="messages-language"
            value={language}
            onChange={(e) => changeLanguage(e.target.value as MessageLanguage)}
            className="input select-themed pr-9 w-full sm:w-52 lg:w-full"
          >
            <option value="es">{es.customerMessages.confirmationLanguageName}</option>
            <option value="en">{en.customerMessages.confirmationLanguageName}</option>
          </select>
        </div>
      </div>

      <ReminderTimingBlock
        settings={settings}
        onSaved={(saved) => setSettings((current) => (current ? { ...current, ...saved } : current))}
      />
      </aside>

      <div className="p-4 sm:p-5 md:p-6 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 space-y-9 min-w-0 lg:max-h-full lg:overflow-y-auto scrollbar-slim">

      {SECTION_ORDER.map((section) => {
        const inSection = shown.filter((m) => m.section === section);
        if (inSection.length === 0) return null;
        return (
          <div key={section} className="space-y-9 pt-8 border-t border-gray-200 dark:border-gray-700 first:pt-0 first:border-t-0">
            <h2 className="text-base font-semibold text-gray-900 dark:text-white">
              {cm[SECTION_KEY[section]]}
            </h2>
            {inSection.map((def) => {
              const reason = dimReason(def, flags);
              const switchField = SWITCH_OF[def.id];
              // A notice the business turned off is shown dimmed too: it is not sent.
              const dimmed = reason !== null || (switchField !== undefined && !settings[switchField]);
              return (
                <MessageBubble
                  key={def.id}
                  bubble={bubbleOf(def, settings, language, settings.usesPets, { asks: flags.asks, releases: flags.releases })}
                  dimmed={dimmed}
                  editable={switchField === undefined || settings[switchField]}
                  onEdit={(field, button) => {
                    opener.current = button;
                    setEditing(field);
                  }}
                  footer={
                    <>
                      {((def.id === "reminder" && flags.reminds) || (def.id === "request" && flags.asks)) && (
                        <p className="text-xs text-gray-600 dark:text-gray-400">
                          {fill(cm.leadLine, {
                            time: durationText(def.id === "request" ? settings.confirmationLeadMinutes : settings.reminderLeadMinutes, cm),
                          })}
                        </p>
                      )}
                      {reason !== null && (
                        <p className="text-xs text-gray-600 dark:text-gray-400">
                          {reason === "reminders" ? cm.remindersOff : reason === "confirmation" ? cm.confirmationOff : reason === "reminder" ? cm.reminderOff : cm.releaseOff}
                        </p>
                      )}
                      {switchField && (
                        <div className="max-w-xl mt-4 pt-4 border-t border-gray-100 dark:border-gray-800">
                          <label className="flex items-start justify-between gap-6 cursor-pointer">
                            <span className="min-w-0 space-y-1">
                              <span className="block text-sm font-medium text-gray-900 dark:text-white">
                                {switchField === "completionMessageEnabled" ? cm.thanksToggle : cm.noticeToggle}
                              </span>
                              <span id={`${def.id}-help`} className="block text-xs leading-relaxed text-gray-600 dark:text-gray-400">
                                {cm[SWITCH_HELP[switchField]]}
                              </span>
                            </span>
                            <input
                              type="checkbox"
                              className="check-themed shrink-0 mt-0.5"
                              checked={settings[switchField]}
                              onChange={(e) => toggleSwitch(switchField, e.target.checked)}
                              aria-describedby={`${def.id}-help`}
                            />
                          </label>
                        </div>
                      )}
                    </>
                  }
                />
              );
            })}
          </div>
        );
      })}

      <div aria-live="polite" className="min-h-5 text-xs font-semibold text-gray-700 dark:text-gray-300">{notice}</div>
      </div>
      </div>

      {editing && (
        <MessageEditor
          key={editing}
          field={editing}
          value={settings[editing]}
          language={language}
          usesPets={settings.usesPets}
          ownerName={settings.ownerName}
          locationReady={Boolean(settings.locationReady)}
          onSave={(value) => saveText(editing, value)}
          onClose={closeEditor}
        />
      )}
    </section>
  );
}
