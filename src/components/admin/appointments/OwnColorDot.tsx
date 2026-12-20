"use client";
// src/components/admin/appointments/OwnColorDot.tsx
// A visit's own color (plan color-de-cita): a small dot in one of Google's event tones. The color comes from Google's
// palette (src/lib/calendar-color.ts), as in "Ajustes del calendario"; it never replaces the status, which keeps its
// icon, word and fill. Always beside its name or hidden from screen readers next to a text that says it.
import { GOOGLE_EVENT_COLORS } from "@/lib/calendar-color";
import { useTranslation } from "@/i18n";

type ColorName = keyof ReturnType<typeof useTranslation>["t"]["crm"]["apps"]["cancelSettings"]["colors"];

/** The name of a Google color ("Salvia"), or "" for an unknown id. */
export function useColorName(): (colorId: string) => string {
  const { t } = useTranslation();
  return (colorId) => t.crm.apps.cancelSettings.colors[colorId as ColorName] ?? "";
}

export default function OwnColorDot({ colorId, size = 10 }: { readonly colorId: string; readonly size?: number }) {
  const tone = GOOGLE_EVENT_COLORS[colorId];
  if (!tone) return null;
  return (
    <span
      aria-hidden="true"
      className="inline-block shrink-0 rounded-full ring-1 ring-black/10 dark:ring-white/30"
      style={{ width: size, height: size, backgroundColor: tone }}
    />
  );
}
