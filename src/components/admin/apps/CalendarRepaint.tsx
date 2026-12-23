"use client";
// src/components/admin/apps/CalendarRepaint.tsx
// "Pintar mis citas por venir" (plan colores-cita-espejo, part B and D, #255; owner D2, D9): the one-time brush. A press
// first counts (GET /api/apps/calendar/repaint, nothing is written) and asks "Sí, pintar"; only that second press paints
// (POST). A press paints at most 150; when more are left the screen says so and the next press goes on. ADMIN only
// (the routes check it). Every text comes from i18n; the error codes are translated with translateApiError.
//
// Metaphor: the big brush for the first day. It tells you how many cards it will paint before it touches one.
import { useState } from "react";
import { Check, CircleAlert, Loader2, Paintbrush } from "lucide-react";
import { useTranslation } from "@/i18n";
import { translateApiError } from "@/i18n/validation";
import { fill } from "@/lib/utils";

const REPAINT_URL = "/api/apps/calendar/repaint";

interface RepaintCount {
  readonly total: number;
  readonly confirmed: number;
  readonly scheduled: number;
  readonly keptOwnColor: number;
  readonly importedExcluded: number;
}

interface RepaintResult {
  readonly painted: number;
  readonly alreadyOk: number;
  readonly skipped: number;
  readonly failed: number;
}

type State =
  | { readonly kind: "idle" }
  | { readonly kind: "counting" }
  | { readonly kind: "asking"; readonly count: RepaintCount }
  | { readonly kind: "painting" }
  | { readonly kind: "done"; readonly result: RepaintResult; readonly left: number | null }
  | { readonly kind: "error"; readonly message: string };

const numberOf = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);

function countOf(body: unknown): RepaintCount {
  const raw = (body ?? {}) as Record<string, unknown>;
  return {
    total: numberOf(raw.total),
    confirmed: numberOf(raw.confirmed),
    scheduled: numberOf(raw.scheduled),
    keptOwnColor: numberOf(raw.keptOwnColor),
    importedExcluded: numberOf(raw.importedExcluded),
  };
}

function resultOf(body: unknown): RepaintResult {
  const raw = (body ?? {}) as Record<string, unknown>;
  return { painted: numberOf(raw.painted), alreadyOk: numberOf(raw.alreadyOk), skipped: numberOf(raw.skipped), failed: numberOf(raw.failed) };
}

const SECONDARY =
  "inline-flex items-center justify-center gap-2 px-3 py-1.5 min-h-11 sm:min-h-0 text-sm font-medium rounded-lg border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors disabled:opacity-50";
const PRIMARY =
  "inline-flex items-center justify-center gap-2 px-3 py-1.5 min-h-11 sm:min-h-0 text-sm font-semibold rounded-lg bg-primary text-[color:var(--on-primary)] hover:opacity-90 transition-opacity disabled:opacity-50";

/** The lines of a count or a result: only the ones above zero, so an empty one is never read aloud. */
function Lines({ items }: { readonly items: readonly (readonly [string, number])[] }) {
  const shown = items.filter(([, n]) => n > 0);
  if (shown.length === 0) return null;
  return (
    <ul className="mt-2 space-y-0.5 text-xs text-gray-600 dark:text-gray-300">
      {shown.map(([text, n]) => (
        <li key={text}>{fill(text, { count: n })}</li>
      ))}
    </ul>
  );
}

export default function CalendarRepaint() {
  const { t } = useTranslation();
  const copy = t.crm.apps.cancelSettings;
  const [state, setState] = useState<State>({ kind: "idle" });

  const failedWith = async (res: Response): Promise<State> => {
    const reply = await res.json().catch(() => ({}));
    return { kind: "error", message: translateApiError(t, reply?.error) ?? copy.repaintError };
  };

  const readCount = async (): Promise<{ ok: true; count: RepaintCount } | { ok: false; state: State }> => {
    const res = await fetch(REPAINT_URL, { cache: "no-store" });
    if (!res.ok) return { ok: false, state: await failedWith(res) };
    return { ok: true, count: countOf(await res.json()) };
  };

  const count = async () => {
    setState({ kind: "counting" });
    try {
      const reply = await readCount();
      setState(reply.ok ? { kind: "asking", count: reply.count } : reply.state);
    } catch {
      setState({ kind: "error", message: copy.repaintError });
    }
  };

  const paint = async () => {
    setState({ kind: "painting" });
    try {
      const res = await fetch(REPAINT_URL, { method: "POST" });
      if (!res.ok) return setState(await failedWith(res));
      const result = resultOf(await res.json());
      // What is left after this press (at most 150 per press): counted again, never guessed. A count that fails
      // leaves the result on screen without the line.
      const after = await readCount().catch(() => null);
      setState({ kind: "done", result, left: after && after.ok ? after.count.total : null });
    } catch {
      setState({ kind: "error", message: copy.repaintError });
    }
  };

  const busy = state.kind === "counting" || state.kind === "painting";

  return (
    <section aria-labelledby="calendar-repaint-title" className="space-y-2">
      <h3 id="calendar-repaint-title" className="text-sm font-semibold text-gray-900 dark:text-white">{copy.repaintTitle}</h3>
      <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400">{copy.repaintDesc}</p>

      {state.kind !== "asking" && (
        <button type="button" onClick={() => void count()} disabled={busy} className={SECONDARY}>
          {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Paintbrush size={16} aria-hidden="true" />}
          {copy.repaintButton}
        </button>
      )}

      <div aria-live="polite">
        {state.kind === "counting" && <p className="text-xs text-gray-500 dark:text-gray-400">{copy.repaintCounting}</p>}
        {state.kind === "painting" && <p className="text-xs text-gray-500 dark:text-gray-400">{copy.repaintPainting}</p>}

        {state.kind === "asking" && (
          // Announced by the aria-live wrapper above (no role="alert": it would be read twice).
          <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-3">
            <p className="text-sm text-gray-800 dark:text-gray-100">
              {state.count.total === 0
                ? copy.repaintNone
                : state.count.total === 1
                  ? copy.repaintCountOne
                  : fill(copy.repaintCountMany, { count: state.count.total })}
            </p>
            <Lines
              items={[
                [copy.repaintConfirmed, state.count.confirmed],
                [copy.repaintScheduled, state.count.scheduled],
                [copy.repaintKept, state.count.keptOwnColor],
                [copy.repaintImportedOut, state.count.importedExcluded],
              ]}
            />
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setState({ kind: "idle" })} className={SECONDARY}>
                {state.count.total === 0 ? t.common.close : copy.repaintNo}
              </button>
              {state.count.total > 0 && (
                <button type="button" onClick={() => void paint()} className={PRIMARY}>
                  {copy.repaintYes}
                </button>
              )}
            </div>
          </div>
        )}

        {state.kind === "done" && (
          <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-3">
            <p className="flex items-center gap-2 text-sm font-medium text-gray-800 dark:text-gray-100">
              <Check size={16} className="shrink-0 text-primary" aria-hidden="true" />
              {copy.repaintDone}
            </p>
            <Lines
              items={[
                [copy.repaintPainted, state.result.painted],
                [copy.repaintAlreadyOk, state.result.alreadyOk],
                [copy.repaintSkipped, state.result.skipped],
                [copy.repaintFailed, state.result.failed],
              ]}
            />
            {state.left !== null && state.left > 0 && (
              <p className="mt-2 text-xs text-gray-700 dark:text-gray-200">{fill(copy.repaintLeft, { count: state.left })}</p>
            )}
          </div>
        )}

        {state.kind === "error" && (
          <p className="flex items-start gap-2 text-xs text-red-600 dark:text-red-400">
            <CircleAlert size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            {state.message}
          </p>
        )}
      </div>
    </section>
  );
}
