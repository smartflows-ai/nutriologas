"use client";
// src/components/admin/whatsapp/messages/MessageEditor.tsx
// The side panel that edits ONE text of "Mensajes personalizados": the field, the tags that are valid for that text,
// a live preview with sample data, the problems of the text with a one-click fix, and "restore default".
// It saves only that text (PATCH /api/tenants/reminders accepts single fields) and never shows braces or internals.
import WhatsAppText from "./WhatsAppText";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Check, Info, Loader2, RotateCcw, Wrench, X } from "lucide-react";
import { useTranslation } from "@/i18n";
import { translateApiError } from "@/i18n/validation";
import { TOKEN_FIELDS, saveIssues, suggestFix, unfilledFields } from "@/lib/reminder-template-rules";
import {
  defaultTextOf, fillSample, messageOfField, pieceOf, tokensFor, type MessageField, type MessageLanguage,
} from "./messages-model";
import { es } from "@/i18n/es";
import { en } from "@/i18n/en";
import { hasVisitDetailTags } from "@/lib/reminder-template-rules";

const inputClass =
  "w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-sm text-gray-900 dark:text-white focus:outline-none focus:border-primary scrollbar-slim";
const chipClass =
  "px-2.5 py-1 rounded-lg text-xs font-medium text-gray-700 dark:text-gray-200 border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800";
const fixClass =
  "inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-medium text-gray-800 dark:text-gray-100 bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800";

interface Props {
  field: MessageField;
  /** The saved text (null = the default). */
  value: string | null;
  language: MessageLanguage;
  usesPets: boolean;
  /** To check what the text needs the business to have filled in (owner name, address). */
  ownerName: string | null | undefined;
  locationReady: boolean;
  onSave: (value: string | null) => Promise<string | null>;
  onClose: () => void;
}

export default function MessageEditor({ field, value, language, usesPets, ownerName, locationReady, onSave, onClose }: Props) {
  const { t } = useTranslation();
  const tx = t.crm.business;
  const cm = t.crm.customMessages;
  const piece = pieceOf(field);
  const message = messageOfField(field);
  const [draft, setDraft] = useState(value ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    // The panel opens on the field, so the person can type at once.
    const id = requestAnimationFrame(() => areaRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const trimmed = draft.trim();
  const issues = useMemo(() => (trimmed ? saveIssues(trimmed, piece.kind) : []), [trimmed, piece.kind]);
  const missing = useMemo(
    () => (trimmed ? unfilledFields(trimmed, { ownerName, hasLocation: locationReady }) : []),
    [trimmed, ownerName, locationReady],
  );
  const blocked = issues.length > 0 || missing.length > 0;
  const defaultText = defaultTextOf(piece, language);
  const tokens = tokensFor(piece.kind, usesPets);
  const labelOf = (key: (typeof tokens)[number]) => tx[TOKEN_FIELDS.find((f) => f.key === key)!.labelKey];
  // What the customer reads: the text, or the default when it is empty or cannot be sent.
  // A text with problems is never sent: the default goes out, and the preview says so instead of passing for the draft.
  const fallsBack = trimmed !== "" && issues.length > 0;
  const previewSource = trimmed && !fallsBack ? trimmed : defaultText;
  // A request that names no service, date or time gets those lines above it when it is sent (visit-messages.ts).
  const withDetails = field === "confirmationTemplate" && !hasVisitDetailTags(previewSource);
  const details = (language === "en" ? en : es).customerMessages.confirmationDetails;
  const preview = fillSample(withDetails ? `${details}\n\n${previewSource}` : previewSource, language, usesPets);
  const changed = trimmed !== (value ?? "").trim();

  const locate = (fragment: string) => {
    const el = areaRef.current;
    const start = el ? el.value.indexOf(fragment) : -1;
    if (!el || start < 0) return;
    el.focus();
    el.setSelectionRange(start, start + fragment.length);
  };

  const insert = (label: string) => {
    const token = `[${label}]`;
    const el = areaRef.current;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? draft.length;
    setDraft(draft.slice(0, start) + token + draft.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    const failure = await onSave(trimmed || null);
    setSaving(false);
    if (failure) setError(failure);
  };

  if (!mounted) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end" style={{ fontFamily: "var(--font-family-base), system-ui, sans-serif" }}>
      <button type="button" aria-label={cm.close} onClick={onClose} className="absolute inset-0 bg-black/40 cursor-default" tabIndex={-1} />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="message-editor-title"
        className="relative h-full w-full sm:max-w-lg bg-white dark:bg-gray-950 border-l border-gray-100 dark:border-gray-800 flex flex-col"
      >
        <header className="flex items-start justify-between gap-3 px-5 py-4 border-b border-gray-100 dark:border-gray-800">
          <div className="min-w-0">
            <p className="text-xs text-gray-500 dark:text-gray-400">{cm.editorTitle}</p>
            <h2 id="message-editor-title" className="font-semibold text-gray-900 dark:text-white text-base">
              {cm.pieces[field]}
            </h2>
          </div>
          <button type="button" onClick={onClose} aria-label={cm.close} className="p-2 -m-2 rounded-lg text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800">
            <X size={18} />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto scrollbar-slim px-5 py-4 space-y-5">
          <p className="text-xs text-gray-500 dark:text-gray-400">
            <span className="font-medium text-gray-700 dark:text-gray-300">{cm.usedIn}</span> {cm.items[message.id].usedIn}
          </p>

          <div className="space-y-1.5">
            <label htmlFor="message-editor-text" className="block text-sm font-medium text-gray-900 dark:text-white">
              {cm.textLabel}
            </label>
            <textarea
              id="message-editor-text"
              ref={areaRef}
              rows={6}
              maxLength={600}
              value={draft}
              placeholder={defaultText}
              onChange={(e) => {
                setDraft(e.target.value);
                setError(null);
              }}
              aria-invalid={issues.length > 0}
              aria-describedby={issues.length > 0 ? "message-editor-issues" : "message-editor-hint"}
              className={issues.length > 0 ? `${inputClass} border-red-400 dark:border-red-500 focus:border-red-500` : inputClass}
            />
            <p id="message-editor-hint" className="text-xs text-gray-500 dark:text-gray-400">{cm.defaultHint}</p>

            {issues.length > 0 && (
              <ul id="message-editor-issues" className="space-y-1.5" role="alert">
                {issues.map((issue) => {
                  const fix = suggestFix(draft, issue, piece.kind, tx.tokenTime);
                  const fixLabel = !fix
                    ? ""
                    : fix.action === "replace_time"
                      ? tx.fixReplaceWithTime.replace("{tag}", tx.tokenTime)
                      : fix.action === "remove_paragraph"
                        ? tx.fixRemoveParagraph
                        : fix.action === "fix_punctuation"
                          ? tx.fixKeepOnePeriod
                          : tx.fixRemoveFragment;
                  return (
                    <li key={issue.code} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-red-700 dark:text-red-300">
                      <span className="inline-flex items-start gap-1.5">
                        <AlertCircle size={14} className="shrink-0 mt-px" />
                        <span>{translateApiError(t, issue.code)}</span>
                      </span>
                      {Array.from(new Set(issue.fragments)).map((fragment) => (
                        <button
                          key={fragment}
                          type="button"
                          onClick={() => locate(fragment)}
                          title={tx.locateInText}
                          className="px-1.5 py-0.5 rounded-md font-mono bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950"
                        >
                          {fragment}
                        </button>
                      ))}
                      {issue.code === "confirmation_missing_si" && (
                        <button
                          type="button"
                          onClick={() => setDraft((draft.trimEnd() ? `${draft.trimEnd()}\n\n` : "") + (language === "en" ? "Reply YES to confirm your appointment." : "Responde SI para confirmar tu cita."))}
                          className={fixClass}
                        >
                          <Wrench size={12} />
                          {tx.addConfirmationRequest}
                        </button>
                      )}
                      {fix && (
                        <button type="button" onClick={() => setDraft(fix.text)} className={fixClass}>
                          <Wrench size={12} />
                          {fixLabel}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {missing.length > 0 && (
              <div role="alert" className="flex items-start gap-2 text-xs text-red-700 dark:text-red-300">
                <AlertCircle size={14} className="shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  {missing.map((m) => (
                    <p key={m}>{translateApiError(t, m === "responsable" ? "template_needs_owner_name" : "template_needs_location")}</p>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-xs text-gray-500 dark:text-gray-400 mr-1">{tx.templateInsertLabel}</span>
              {tokens.map((key) => (
                <button key={key} type="button" onClick={() => insert(labelOf(key))} className={chipClass}>
                  {labelOf(key)}
                </button>
              ))}
            </div>
          </div>

          <section aria-labelledby="message-editor-preview" className="space-y-2">
            <h3 id="message-editor-preview" className="text-sm font-medium text-gray-900 dark:text-white">
              {fallsBack ? cm.previewTitleFallback : cm.previewTitle}
            </h3>
            {fallsBack && (
              <p role="status" className="flex items-start gap-1.5 text-xs text-gray-700 dark:text-gray-300">
                <Info size={14} className="shrink-0 mt-px" />
                <span>{cm.previewFallbackNotice}</span>
              </p>
            )}
            <div className="rounded-xl rounded-tl-sm border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 px-4 py-3 text-sm text-gray-900 dark:text-gray-100 whitespace-pre-wrap break-words">
              <WhatsAppText text={preview} />
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400">{cm.previewNote}</p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-medium text-gray-900 dark:text-white">{cm.defaultTitle}</h3>
            <p className="text-xs text-gray-600 dark:text-gray-400 whitespace-pre-wrap break-words">{defaultText}</p>
            <button
              type="button"
              onClick={() => {
                setDraft("");
                setError(null);
              }}
              disabled={!trimmed}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-700 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <RotateCcw size={13} />
              {cm.restoreDefault}
            </button>
          </section>

          {error && (
            <div role="alert" className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 flex items-center gap-3 text-red-700 dark:text-red-300 text-sm">
              <AlertCircle size={16} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <footer className="flex items-center justify-between gap-3 px-5 py-4 border-t border-gray-100 dark:border-gray-800">
          <span id="message-editor-blocked" className="text-xs text-red-600 dark:text-red-400">
            {blocked ? (issues.length > 0 ? cm.cannotSave : cm.cannotSaveFields) : ""}
          </span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="btn-secondary min-h-11 sm:min-h-0">
              {cm.cancel}
            </button>
            <button
              type="button"
              onClick={save}
              disabled={saving || blocked || !changed}
              aria-describedby={blocked ? "message-editor-blocked" : undefined}
              className="btn-primary inline-flex items-center gap-2 min-h-11 sm:min-h-0"
            >
              {saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
              {saving ? cm.saving : cm.save}
            </button>
          </div>
        </footer>
      </aside>
    </div>,
    document.body,
  );
}
