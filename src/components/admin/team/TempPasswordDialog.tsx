"use client";
// src/components/admin/team/TempPasswordDialog.tsx
// Shows a temporary password once, right after the owner creates a user or resets a password.
// It lives only in this component's props: it is never stored, and closing the dialog drops it.
import { useRef, useState } from "react";
import { Check, Copy, KeyRound } from "lucide-react";
import { useTranslation } from "@/i18n";
import Dialog from "@/components/ui/feedback/Dialog";

interface Props {
  name: string;
  password: string;
  onClose: () => void;
}

export default function TempPasswordDialog({ name, password, onClose }: Props) {
  const { t } = useTranslation();
  const tx = t.team;
  const [isCopied, setIsCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const doneRef = useRef<HTMLButtonElement>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(password);
      setIsCopied(true);
      setCopyFailed(false);
    } catch {
      // Clipboard blocked by the browser: the owner can still select the text by hand.
      setCopyFailed(true);
    }
  };

  // No close on a click outside or Escape (dismissible={false}): the password cannot be shown again, so closing
  // must be deliberate. Focus lands on "Done" so a keyboard or screen-reader user is told a one-time password is on
  // screen; Dialog keeps Tab inside.
  return (
    <Dialog
      role="alertdialog"
      dismissible={false}
      onClose={onClose}
      initialFocusRef={doneRef}
      icon={<KeyRound size={20} className="text-primary shrink-0 mt-1" aria-hidden="true" />}
      title={tx.tempTitle}
      description={tx.tempBody.replace("{name}", () => name)}
    >
      <div className="mt-4 flex items-stretch gap-2">
        <code className="flex-1 min-w-0 px-3 py-3 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 text-base font-mono text-gray-900 dark:text-white break-all select-all">
          {password}
        </code>
        <button type="button" onClick={copy} className="btn-secondary inline-flex items-center gap-2 min-h-11 shrink-0">
          {isCopied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
          {isCopied ? tx.copied : tx.copy}
        </button>
      </div>
      {copyFailed && <p role="alert" className="text-xs text-[color:var(--feedback-danger)] mt-2">{tx.copyFailed}</p>}

      <p className="text-xs text-gray-500 dark:text-gray-400 mt-3">{tx.tempWarning}</p>

      <div className="flex justify-end mt-6">
        <button ref={doneRef} type="button" autoFocus onClick={onClose} className="btn-primary text-[color:var(--on-primary)] min-h-11 px-5">
          {tx.done}
        </button>
      </div>
    </Dialog>
  );
}
