"use client";
// src/components/admin/whatsapp/AssignSelect.tsx
// The owner's "assign" menu of an open chat, used by the help band and by the row of a chat with no open request.
// Someone in charge who is no longer in the list (inactive, or another role) still shows by name, so the menu is
// never blank and the chat can be released.
import { useHelpTexts } from "./HelpRowBadge";

export interface HelpAssistant {
  id: string;
  name: string | null;
  email: string;
  whatsappNumber: string | null;
}

export interface AssignSelectProps {
  assignedToId: string | null;
  assignedToName: string | null;
  assistants: HelpAssistant[];
  busy: boolean;
  onAssign: (assigneeId: string | null) => void;
}

export default function AssignSelect({ assignedToId, assignedToName, assistants, busy, onAssign }: AssignSelectProps) {
  const { help } = useHelpTexts();
  const unlisted = assignedToId !== null && !assistants.some((assistant) => assistant.id === assignedToId);
  return (
    <label className="inline-flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300 shrink-0 max-sm:w-full">
      <span className="whitespace-nowrap">{help.assign}</span>
      <select
        className="input py-1.5 text-sm min-w-0 max-sm:w-0 max-sm:flex-1 max-sm:min-h-11 sm:max-w-[11rem]"
        disabled={busy}
        value={assignedToId ?? ""}
        onChange={(event) => onAssign(event.target.value === "" ? null : event.target.value)}
      >
        <option value="">{help.assignNone}</option>
        {unlisted && <option value={assignedToId}>{assignedToName}</option>}
        {assistants.map((assistant) => (
          <option key={assistant.id} value={assistant.id}>
            {(assistant.name || assistant.email) + (assistant.whatsappNumber ? "" : help.assignNoWhatsapp)}
          </option>
        ))}
      </select>
    </label>
  );
}
