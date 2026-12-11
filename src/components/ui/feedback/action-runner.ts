// src/components/ui/feedback/action-runner.ts
// Runs an action once at a time: a second click while it runs does nothing. The error the screen shows is always
// the translated text from toErrorText, never the raw error. Pure, so it can be tested without React (useAction wraps it).

export type ActionStatus = "idle" | "busy" | "done" | "error";

export interface ActionState {
  status: ActionStatus;
  error: string | null;
}

export const IDLE_ACTION: ActionState = { status: "idle", error: null };

interface RunnerDeps {
  onChange: (state: ActionState) => void;
  toErrorText: (err: unknown) => string;
}

export function createActionRunner<A extends unknown[]>(action: (...args: A) => Promise<unknown>, deps: RunnerDeps) {
  let running = false;

  /** Resolves true when the action finished, false when it failed or was already running. */
  async function run(...args: A): Promise<boolean> {
    if (running) return false;
    running = true;
    deps.onChange({ status: "busy", error: null });
    try {
      await action(...args);
      deps.onChange({ status: "done", error: null });
      return true;
    } catch (err) {
      deps.onChange({ status: "error", error: deps.toErrorText(err) });
      return false;
    } finally {
      running = false;
    }
  }

  return { run };
}
