"use client";
// src/components/admin/whatsapp/HelpBanner.tsx
// The strip above an open chat that needs a person, in ONE row (#250, rule 8): the reason, then priority, wait and who is in
// charge, and on the right the actions (take, mark handled, assign), always in view. The text cuts with an ellipsis, never
// the buttons; the full sentence (with "Necesita ayuda") is in the title. On a phone the buttons are icons of 44 px with
// their name for screen readers, and the owner's "assign" menu takes a second row. Only the owner sees "assign".
import { AlertCircle, AlertTriangle, Check, UserCheck } from "lucide-react";
import { helpTone } from "@/lib/help-view";
import { HELP_TEXT_CLASS } from "./helpTone";
import { useHelpTexts } from "./HelpRowBadge";

export interface HelpAssistant {
  id: string;
  name: string | null;
  email: string;
  whatsappNumber: string | null;
}

interface Props {
  helpReason: string | null;
  /** Catalog item the customer asked about, when the reason names one. */
  itemName?: string | null;
  helpPriority: number;
  helpRequestedAt: string | null;
  isTaken: boolean;
  wroteAgain?: boolean;
  assignedToId: string | null;
  assignedToName: string | null;
  assistants: HelpAssistant[];
  canAssign: boolean;
  busy: boolean;
  now: Date;
  onTake: () => void;
  onResolve: () => void;
  onAssign: (assigneeId: string | null) => void;
}

const BUTTON_CLASS = "btn-secondary shrink-0 inline-flex items-center justify-center gap-1.5 min-h-11 min-w-11 sm:min-h-0 sm:min-w-0 text-sm disabled:opacity-50";

export default function HelpBanner(props: Props) {
  const { help, reasonText, waitingText } = useHelpTexts();
  const tone = helpTone(props.helpPriority);
  if (tone === "none") return null;
  const Icon = tone === "high" ? AlertTriangle : AlertCircle;
  const priorityLabel = props.helpPriority >= 3 ? help.priority.critical : props.helpPriority === 2 ? help.priority.high : help.priority.medium;
  const waited = waitingText(props.helpRequestedAt, props.now);
  const inCharge = props.assignedToName || (props.assignedToId ? "" : help.unassigned);
  const reason = `${reasonText(props.helpReason)}${props.itemName ? ` (${props.itemName})` : ""}`;
  const meta = [
    priorityLabel,
    waited ? `${help.waiting} ${waited}` : "",
    `${props.isTaken ? help.taking : help.inCharge}: ${inCharge}`,
    props.wroteAgain ? help.wroteAgain : "",
  ].filter(Boolean).join(" · ");
  // A phone has no hover, so the title never shows: priority and wait get their own short line there.
  const phoneMeta = [priorityLabel, waited ? `${help.waiting} ${waited}` : ""].filter(Boolean).join(" · ");
  // The strip cuts its text; this is the whole sentence, as it was before the strip became one row.
  const fullText = `${help.needsHelp}: ${reason} · ${meta}`;

  return (
    <div className="border-b border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 px-2 md:px-3 py-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
      <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center gap-x-3" title={fullText}>
        <span className={`inline-flex items-center gap-1.5 text-sm font-semibold min-w-0 sm:max-w-[60%] ${HELP_TEXT_CLASS[tone]}`}>
          <Icon size={16} className="shrink-0 max-md:hidden" aria-hidden="true" />
          <span className="truncate">{reason}</span>
        </span>
        <span className="sm:hidden min-w-0 truncate text-xs text-gray-500 dark:text-gray-400">{phoneMeta}</span>
        <span className="hidden sm:block min-w-0 truncate text-xs text-gray-500 dark:text-gray-400">{meta}</span>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {!props.isTaken && (
          <button type="button" disabled={props.busy} onClick={props.onTake} aria-label={help.take} title={help.take} className={BUTTON_CLASS}>
            <UserCheck size={14} aria-hidden="true" />
            <span className="hidden sm:inline">{help.take}</span>
          </button>
        )}
        <button type="button" disabled={props.busy} onClick={props.onResolve} aria-label={help.resolve} title={help.resolve} className={BUTTON_CLASS}>
          <Check size={14} aria-hidden="true" />
          <span className="hidden sm:inline">{help.resolve}</span>
        </button>
      </div>
      {props.canAssign && (
        <label className="inline-flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300 shrink-0 max-sm:w-full">
          <span className="whitespace-nowrap">{help.assign}</span>
          <select
            className="input py-1.5 text-sm min-w-0 max-sm:flex-1 sm:max-w-[11rem]"
            disabled={props.busy}
            value={props.assignedToId ?? ""}
            onChange={(event) => props.onAssign(event.target.value === "" ? null : event.target.value)}
          >
            <option value="">{help.assignNone}</option>
            {props.assistants.map((assistant) => (
              <option key={assistant.id} value={assistant.id}>
                {(assistant.name || assistant.email) + (assistant.whatsappNumber ? "" : help.assignNoWhatsapp)}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
