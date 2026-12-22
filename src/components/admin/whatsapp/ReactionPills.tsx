"use client";
// src/components/admin/whatsapp/ReactionPills.tsx
// Ticket #250, rule 2: the reactions of a message, as small pills on the bottom corner of its bubble. The emoji is the
// contact's or the team's own content (the "no emojis" rule is about buttons and icons of the screen). The bubble that
// holds them is `relative` and leaves room under it.
import { useTranslation } from "@/i18n";
import type { ReactionPill } from "@/lib/chat-reactions";

export function ReactionPills({ pills }: { pills: ReactionPill[] }) {
  const { t } = useTranslation();
  if (pills.length === 0) return null;
  return (
    <div className="absolute -bottom-3 left-2 flex gap-1">
      {pills.map((pill) => (
        <span
          key={pill.emoji}
          role="img"
          aria-label={t.crm.whatsapp.reactionLabel.replace("{emoji}", pill.emoji)}
          className="inline-flex items-center gap-0.5 rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-1.5 py-0.5 text-xs leading-none text-gray-900 dark:text-white"
        >
          {pill.emoji}
          {pill.count > 1 && <span className="text-[11px] tabular-nums">{pill.count}</span>}
        </span>
      ))}
    </div>
  );
}
