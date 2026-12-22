"use client";
// src/components/admin/whatsapp/SoundToggle.tsx
// The bell of the new-message sound (plan importadas-mover-google §D): on by default, muted per computer. While the
// browser still keeps sound asleep (no click or key yet) it says so. Theme tokens only; text from i18n.
import { Bell, BellOff } from "lucide-react";
import { useTranslation } from "@/i18n";
import type { NewMessageSound } from "./useNewMessageSound";

export function SoundToggle({ sound }: { sound: NewMessageSound }) {
  const { t } = useTranslation();
  const copy = t.crm.whatsapp.sound;
  const label = sound.muted ? copy.muted : sound.waiting ? copy.waiting : copy.on;
  const Icon = sound.muted ? BellOff : Bell;
  return (
    <button
      type="button"
      onClick={sound.toggleMuted}
      aria-label={label}
      aria-pressed={!sound.muted}
      title={label}
      className={`shrink-0 min-h-11 min-w-11 sm:min-h-0 sm:min-w-0 p-1.5 flex items-center justify-center rounded-full transition-colors hover:bg-gray-100 dark:hover:bg-gray-800 ${
        sound.muted ? "text-gray-400 dark:text-gray-500" : "text-primary"
      } ${!sound.muted && sound.waiting ? "opacity-60" : ""}`}
    >
      <Icon className="w-4 h-4" aria-hidden="true" />
    </button>
  );
}
