"use client";
// src/components/admin/whatsapp/AssignmentToaster.tsx
// The in-app notice when the owner puts this person in charge of a WhatsApp chat: who the customer is, why the chat
// needs help, and what to do. It shows on any admin screen, once per assignment (the seen list is kept in this browser
// only, so a reload does not repeat it). The WhatsApp reminder for the same assignment is sent by the server.
// It goes through notify.custom, so it shares the corner, the stack and the layer with every other notice.
import { useEffect, useRef } from "react";
import Link from "next/link";
import { UserCheck, X } from "lucide-react";
import { assignmentKey, newAssignments, type AssignmentView } from "@/lib/help-view";
import { useHelpTexts } from "./HelpRowBadge";
import { notify } from "@/components/ui/feedback/notify";

const REFRESH_MS = 15_000;
const VISIBLE_MS = 15_000;
const SEEN_STORAGE_KEY = "newaigent.help.seenAssignments";
const SEEN_LIMIT = 200;

function readSeen(): Set<string> {
  try {
    const raw = window.localStorage.getItem(SEEN_STORAGE_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(list) ? list.filter((item): item is string => typeof item === "string") : []);
  } catch {
    return new Set();
  }
}

function writeSeen(seen: Set<string>): void {
  try {
    window.localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify(Array.from(seen).slice(-SEEN_LIMIT)));
  } catch {
    // Storage can be blocked: the notice then may repeat after a reload, which is harmless.
  }
}

type HelpTexts = ReturnType<typeof useHelpTexts>;

/** One assignment card: who the customer is, why the chat needs help, what to do, and a way to close it. */
function AssignmentNotice({ item, texts, onDismiss }: { item: AssignmentView; texts: HelpTexts; onDismiss: () => void }) {
  const { help, reasonText } = texts;
  return (
    <div
      role="status"
      style={{ fontFamily: "var(--font-family-base), system-ui, sans-serif" }}
      className="flex w-full sm:w-[356px] gap-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 shadow-lg"
    >
      <UserCheck size={18} className="text-primary shrink-0 mt-0.5" aria-hidden="true" />
      <div className="flex-1 min-w-0 space-y-1">
        <p className="text-sm font-semibold text-gray-900 dark:text-white">
          {item.kind === "unattended" ? help.unattendedTitle : help.assignedTitle}
        </p>
        <p className="text-sm text-gray-700 dark:text-gray-300 truncate">
          {item.contact} · {reasonText(item.reason)}
        </p>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {item.kind === "unattended" ? help.unattendedBody : item.priority > 0 ? help.assignedUrgent : help.assignedPlain}
        </p>
        <Link href={`/admin/whatsapp?chat=${item.id}`} className="inline-block text-sm font-medium text-primary hover:underline">
          {help.openChat}
        </Link>
      </div>
      <button
        type="button"
        aria-label={help.dismissNotice}
        onClick={onDismiss}
        className="text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white shrink-0 self-start"
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

export default function AssignmentToaster() {
  const texts = useHelpTexts();
  // The check runs on a timer set once; the ref keeps the texts of the current language.
  const textsRef = useRef(texts);
  textsRef.current = texts;
  const seenRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        const res = await fetch("/api/apps/whatsapp/help-count", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { assignments?: AssignmentView[] };
        if (!seenRef.current) seenRef.current = readSeen();
        const fresh = newAssignments(data.assignments ?? [], seenRef.current, new Date());
        if (fresh.length === 0) return;
        for (const item of fresh) seenRef.current.add(assignmentKey(item));
        writeSeen(seenRef.current);
        for (const item of fresh) {
          notify.custom((dismiss) => <AssignmentNotice item={item} texts={textsRef.current} onDismiss={dismiss} />, {
            id: `assignment:${assignmentKey(item)}`,
            durationMs: VISIBLE_MS,
          });
        }
      } catch {
        // The check runs again in a few seconds; a failed one shows nothing.
      }
    };
    void check();
    const timer = window.setInterval(check, REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  return null;
}
