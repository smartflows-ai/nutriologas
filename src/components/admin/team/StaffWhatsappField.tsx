"use client";
// src/components/admin/team/StaffWhatsappField.tsx
// The WhatsApp number a staff member receives "a chat needs help" notices on. The owner sets it; an empty value
// clears it. The server validates the number and refuses the business line and the owner's own number.
import { useState } from "react";
import { useTranslation } from "@/i18n";
import { useAction } from "@/components/ui/feedback/useAction";
import InlineStatus from "@/components/ui/feedback/InlineStatus";

interface Props {
  userId: string;
  /** Number stored for this user, or null when none. */
  value: string | null;
  disabled: boolean;
  onSaved: () => void;
}

export default function StaffWhatsappField({ userId, value, disabled, onSaved }: Props) {
  const { t } = useTranslation();
  const tx = t.team;
  const [draft, setDraft] = useState(value ?? "");
  const inputId = `staff-whatsapp-${userId}`;
  const isChanged = draft.trim() !== (value ?? "");
  const isEmpty = !draft.trim();

  // "Saved" or the translated error beside the button (the server refuses the business line and the owner's own number).
  const save = useAction(async () => {
    const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "set_whatsapp", whatsappNumber: draft }),
    });
    const data: { error?: string; whatsappNumber?: string | null } = await res.json().catch(() => ({}));
    if (!res.ok) throw data;
    setDraft(data.whatsappNumber ?? "");
    onSaved();
  });
  const isSaving = save.busy;

  return (
    <div className="mt-3">
      <label htmlFor={inputId} className="block text-xs text-gray-500 dark:text-gray-400">
        {tx.whatsappLabel}
      </label>
      <div className="mt-1 flex flex-col sm:flex-row gap-2">
        <input
          id={inputId}
          type="tel"
          inputMode="tel"
          autoComplete="off"
          value={draft}
          maxLength={24}
          disabled={disabled || isSaving}
          placeholder={tx.whatsappPlaceholder}
          onChange={(event) => setDraft(event.target.value)}
          className="input sm:max-w-xs"
        />
        <button
          type="button"
          disabled={disabled || isSaving || !isChanged || isEmpty}
          onClick={() => void save.run()}
          className="btn-secondary inline-flex items-center justify-center min-h-11 sm:min-h-0 disabled:opacity-50"
        >
          {tx.whatsappSave}
        </button>
        <InlineStatus state={save.inline} message={save.error} />
      </div>
      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{isEmpty ? tx.whatsappRequired : value ? tx.whatsappHint : tx.whatsappEmpty}</p>
    </div>
  );
}
