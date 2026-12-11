"use client";
// src/components/ui/feedback/useAction.ts
// Runs an action once, even on a double click, and reports its result where the person is looking:
// - where: "inline" (default) -> for a card with its own save button; pair it with <InlineStatus state={inline} message={error} />.
//   "Saved" shows for 3 seconds; an error stays until the next try.
// - where: "toast" -> for an action from a list or a menu: a floating notice with `success`, or the error.
// The error is always translated (feedbackErrorText); throw the API's error code, never show the raw response.
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "@/i18n";
import { createActionRunner, IDLE_ACTION, type ActionState } from "./action-runner";
import { feedbackErrorText } from "./feedback-error";
import { SAVED_VISIBLE_MS, type InlineState } from "./feedback-kinds";
import { notify } from "./notify";

interface ActionOptions {
  where?: "inline" | "toast";
  /** Translated text of the success notice (toast only). */
  success?: string;
}

const INLINE: Record<ActionState["status"], InlineState> = { idle: "idle", busy: "saving", done: "saved", error: "error" };

export function useAction<A extends unknown[]>(action: (...args: A) => Promise<unknown>, options: ActionOptions = {}) {
  const { t } = useTranslation();
  const [state, setState] = useState<ActionState>(IDLE_ACTION);
  const live = useRef({ action, options, t });
  live.current = { action, options, t };

  const runner = useMemo(
    () =>
      createActionRunner((...args: A) => live.current.action(...args), {
        toErrorText: (err) => feedbackErrorText(live.current.t, err),
        onChange: (next) => {
          setState(next);
          const { where = "inline", success } = live.current.options;
          if (where !== "toast") return;
          if (next.status === "done" && success) notify.success(success);
          if (next.status === "error" && next.error) notify.error(next.error);
        },
      }),
    []
  );

  // "Saved" beside the button fades after a few seconds; the timer is cleared if the card goes away.
  useEffect(() => {
    if (state.status !== "done" || (live.current.options.where ?? "inline") !== "inline") return;
    const timer = setTimeout(() => setState(IDLE_ACTION), SAVED_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [state]);

  return {
    run: runner.run,
    busy: state.status === "busy",
    error: state.error,
    inline: INLINE[state.status],
  };
}
