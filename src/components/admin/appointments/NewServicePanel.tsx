"use client";
// src/components/admin/appointments/NewServicePanel.tsx
// "Nuevo servicio" from the visit form (plan importadas-mover-google v13, Part 5): a panel from the right, over the
// visit, like "Editar mensaje" in WhatsApp; full screen on phones. Only a name, a duration and a price (and the
// modality when the business offers both). The visit behind keeps everything typed: Esc and Cancelar close only this.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Loader2, Plus, X } from "lucide-react";
import { useTranslation } from "@/i18n";
import { translateApiError } from "@/i18n/validation";
import DurationField from "@/components/admin/products/DurationField";
import RadioOption from "@/components/ui/RadioOption";

type Modes = "IN_PERSON" | "ONLINE" | "BOTH";
type PriceMode = "FIXED" | "FROM" | "ON_REQUEST";
const PRICE_MODES: readonly PriceMode[] = ["FIXED", "FROM", "ON_REQUEST"];

interface Props {
  /** Tenant.serviceModes: the modality is asked only when it is BOTH. */
  businessModes: Modes;
  onClose: () => void;
  /** The service to choose in the visit: the new one, or the one that already had that name. */
  onCreated: (serviceId: string) => void;
}

const LABEL = "block text-sm font-medium text-gray-900 dark:text-white mb-1.5";
// 16 px on phones so iOS does not zoom into the field.
const INPUT = "input bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-base sm:text-sm";
const NAME_MIN = 2;

export default function NewServicePanel({ businessModes, onClose, onCreated }: Props) {
  const { t } = useTranslation();
  const copy = t.agenda.form;
  const [name, setName] = useState("");
  const [minutes, setMinutes] = useState<number | null>(null);
  // How the price is stated (owner, 19-dic): a business may not know it until it sees the patient, and must not promise one.
  const [priceMode, setPriceMode] = useState<PriceMode>("FIXED");
  const [price, setPrice] = useState("");
  const [modes, setModes] = useState<Modes | "">("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [taken, setTaken] = useState<{ id: string } | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  // Esc closes this panel only: caught first (capture) and stopped, so the visit behind stays open.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const priceNumber = price.trim() === "" ? null : Number(price);
  const priceReady =
    priceMode === "ON_REQUEST" ||
    (priceNumber !== null && Number.isFinite(priceNumber) && (priceMode === "FROM" ? priceNumber > 0 : priceNumber >= 0));
  const ready = name.trim().length >= NAME_MIN && minutes !== null && priceReady;
  const priceModeLabel: Record<PriceMode, string> = {
    FIXED: t.productsAdmin.priceModeFixed,
    FROM: t.productsAdmin.priceModeFrom,
    ON_REQUEST: t.productsAdmin.priceModeOnRequest,
  };
  const priceModeHint: Record<PriceMode, string> = {
    FIXED: t.productsAdmin.priceModeHintFixed,
    FROM: t.productsAdmin.priceModeHintFrom,
    ON_REQUEST: copy.newServiceOnRequestHint,
  };

  const create = async () => {
    if (!ready || saving) return;
    setSaving(true);
    setError(null);
    setTaken(null);
    try {
      const res = await fetch("/api/appointments/services", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          durationMinutes: minutes,
          priceMode,
          ...(priceMode === "ON_REQUEST" ? {} : { price: priceNumber }),
          visitModes: modes || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.service?.id) {
        onCreated(data.service.id);
        return;
      }
      if (data.error === "service_name_taken" && typeof data.serviceId === "string") setTaken({ id: data.serviceId });
      setError(translateApiError(t, data.error) ?? t.apiErrors.internal_error);
    } catch {
      setError(t.apiErrors.internal_error);
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex justify-end"
      style={{ fontFamily: "var(--font-family-base), system-ui, sans-serif" }}
      onClick={(e) => e.stopPropagation()}
    >
      <button type="button" aria-label={t.common.close} onClick={onClose} className="absolute inset-0 bg-black/40 cursor-default" tabIndex={-1} />
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-service-title"
        className="relative h-full w-full sm:max-w-md bg-white dark:bg-gray-950 border-l border-gray-200 dark:border-gray-800 shadow-lg flex flex-col"
        onSubmit={(e) => {
          // The visit form is this panel's parent in React: its submit must never fire from here.
          e.preventDefault();
          e.stopPropagation();
          void create();
        }}
      >
        <header className="flex items-start justify-between gap-3 px-4 sm:px-5 py-4 border-b border-gray-200 dark:border-gray-800">
          <div className="min-w-0">
            <p className="text-xs text-gray-500 dark:text-gray-400">{copy.newServiceFor}</p>
            <h2 id="new-service-title" className="font-semibold text-gray-900 dark:text-white text-base">{copy.newService}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="h-11 w-11 -mr-2.5 -mt-2 shrink-0 flex items-center justify-center rounded-lg text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto overscroll-contain scrollbar-slim px-4 sm:px-5 py-5 space-y-5">
          <div>
            <label htmlFor="new-service-name" className={LABEL}>{copy.newServiceName}</label>
            <input
              id="new-service-name"
              ref={nameRef}
              value={name}
              maxLength={120}
              onChange={(e) => {
                setName(e.target.value);
                setTaken(null);
                setError(null);
              }}
              placeholder={copy.newServiceNamePlaceholder}
              autoComplete="off"
              className={INPUT}
            />
          </div>

          <div>
            <label htmlFor="new-service-duration" className={LABEL}>{copy.newServiceDuration}</label>
            <DurationField id="new-service-duration" initialMinutes={null} onChange={setMinutes} />
          </div>

          <fieldset>
            <legend className={LABEL}>{t.productsAdmin.priceMode}</legend>
            <div className="space-y-0.5">
              {PRICE_MODES.map((m) => (
                <RadioOption key={m} name="new-service-price-mode" value={m} checked={priceMode === m} onChange={() => setPriceMode(m)} label={priceModeLabel[m]} />
              ))}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400" aria-live="polite">{priceModeHint[priceMode]}</p>
          </fieldset>

          {priceMode !== "ON_REQUEST" && (
            <div>
              <label htmlFor="new-service-price" className={LABEL}>{priceMode === "FROM" ? t.productsAdmin.startingPrice : copy.newServicePrice}</label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-400" aria-hidden="true">$</span>
                <input
                  id="new-service-price"
                  type="number"
                  inputMode="decimal"
                  min={priceMode === "FROM" ? 0.01 : 0}
                  step="0.01"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  aria-describedby={priceMode === "FIXED" ? "new-service-price-hint" : undefined}
                  className={`${INPUT} pl-7`}
                />
              </div>
              {priceMode === "FIXED" && (
                <p id="new-service-price-hint" className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t.productsAdmin.freePriceHint}</p>
              )}
            </div>
          )}

          {businessModes === "BOTH" && (
            <div>
              <label htmlFor="new-service-modes" className={LABEL}>{copy.newServiceModes}</label>
              <select id="new-service-modes" value={modes} onChange={(e) => setModes(e.target.value as Modes | "")} className={INPUT}>
                <option value="">{copy.newServiceModesSame}</option>
                <option value="IN_PERSON">{t.productsAdmin.visitModesInPerson}</option>
                <option value="ONLINE">{t.productsAdmin.visitModesOnline}</option>
                <option value="BOTH">{t.productsAdmin.visitModesBoth}</option>
              </select>
            </div>
          )}

          <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400">{copy.newServiceVisible}</p>

          {error && (
            <div role="alert" className="rounded-lg border border-gray-200 dark:border-gray-800 p-3">
              <p className="flex items-start gap-2 text-sm text-gray-800 dark:text-gray-100">
                <AlertCircle size={16} className="mt-0.5 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
                {error}
              </p>
              {taken && (
                <button
                  type="button"
                  onClick={() => onCreated(taken.id)}
                  className="mt-2 ml-6 min-h-11 sm:min-h-0 text-sm font-semibold text-primary hover:underline"
                >
                  {copy.newServiceChooseTaken}
                </button>
              )}
            </div>
          )}
        </div>

        <footer className="flex items-center justify-end gap-2 px-4 sm:px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-gray-200 dark:border-gray-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 min-h-11 sm:min-h-0 text-sm font-medium rounded-lg border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
          >
            {t.agenda.cancel}
          </button>
          <button type="submit" disabled={!ready || saving} className="btn-primary inline-flex items-center justify-center gap-2 min-h-11 sm:min-h-0">
            {saving ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
            {saving ? copy.newServiceCreating : copy.newServiceCreate}
          </button>
        </footer>
      </form>
    </div>,
    document.body,
  );
}
