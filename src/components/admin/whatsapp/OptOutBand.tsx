"use client";
// src/components/admin/whatsapp/OptOutBand.tsx
// The patient asked to stop messages (QA 2026-11-20): say what that blocks, and offer the way back. Bringing messages
// back is the patient's new consent, so a person ticks the box before the button works.
import { Bell, BellOff } from "lucide-react";
import { useTranslation } from "@/i18n";

interface Props {
  reactivateChecked: boolean;
  setReactivateChecked: (checked: boolean) => void;
  helpBusy: boolean;
  onReactivate: () => void;
}

export default function OptOutBand({ reactivateChecked, setReactivateChecked, helpBusy, onReactivate }: Props) {
  const { t } = useTranslation();
  return (
    <div className="border-b border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
      <span className="inline-flex items-start gap-1.5 text-sm text-gray-700 dark:text-gray-200">
        <BellOff size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
        {t.crm.whatsapp.help.optedOutNote}
      </span>
      <div className="flex flex-col items-end gap-2">
        <label className="inline-flex items-start gap-2 text-sm text-gray-700 dark:text-gray-200">
          <input
            type="checkbox"
            checked={reactivateChecked}
            onChange={(e) => setReactivateChecked(e.target.checked)}
            disabled={helpBusy}
            className="check-themed"
          />
          {t.crm.whatsapp.help.reactivateCheck}
        </label>
        <button
          type="button"
          disabled={helpBusy || !reactivateChecked}
          onClick={onReactivate}
          className={`${reactivateChecked ? "btn-primary" : "btn-secondary"} inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-0 text-sm`}
        >
          <Bell size={14} aria-hidden="true" />
          {t.crm.whatsapp.help.reactivate}
        </button>
      </div>
    </div>
  );
}
