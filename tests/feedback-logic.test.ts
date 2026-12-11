// tests/feedback-logic.test.ts
// One way to ask before an action and to report its result (plan .claude/plans/confirmaciones-ui.plan.md, PR 1).
// Tests the pure logic of the shared pieces in src/components/ui/feedback/: there is no React renderer in the repo,
// so the components stay thin and every decision they make lives in these functions.
// Run with: npx tsx --test tests/feedback-logic.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { es } from "../src/i18n/es";
import { en } from "../src/i18n/en";
import { FEEDBACK_KINDS, TOAST_LAYOUT, UNDO_MS, inlineStatusView } from "../src/components/ui/feedback/feedback-kinds";
import { nextFocusIndex, initialFocusTarget, canDismiss } from "../src/components/ui/feedback/dialog-logic";
import { createActionRunner, type ActionState } from "../src/components/ui/feedback/action-runner";
import { feedbackErrorText } from "../src/components/ui/feedback/feedback-error";
import { LAYER } from "../src/components/ui/feedback/layers";

// ---------- kind -> icon -> word ----------

test("every kind carries an icon and a word, never color alone", () => {
  for (const [kind, view] of Object.entries(FEEDBACK_KINDS)) {
    assert.ok(view.icon, `${kind} has no icon`);
    assert.ok(es.feedback[view.word].trim(), `${kind} has no Spanish word`);
    assert.ok(en.feedback[view.word].trim(), `${kind} has no English word`);
  }
});

test("success uses the business color; error and warning use the fixed status tokens (D5)", () => {
  assert.match(FEEDBACK_KINDS.success.tone, /text-primary/);
  assert.match(FEEDBACK_KINDS.error.tone, /var\(--feedback-danger\)/);
  assert.match(FEEDBACK_KINDS.warning.tone, /var\(--feedback-warning\)/);
  for (const view of Object.values(FEEDBACK_KINDS)) {
    assert.doesNotMatch(view.tone, /#[0-9a-f]{3,8}\b|(red|green|amber|emerald|yellow|blue)-\d{2,3}/i);
  }
});

test("an error is announced at once and stays until it is closed; the others close by themselves", () => {
  assert.equal(FEEDBACK_KINDS.error.role, "alert");
  assert.equal(FEEDBACK_KINDS.error.durationMs, Infinity);
  for (const kind of ["success", "info", "warning"] as const) {
    assert.equal(FEEDBACK_KINDS[kind].role, "status");
    assert.ok(Number.isFinite(FEEDBACK_KINDS[kind].durationMs) && FEEDBACK_KINDS[kind].durationMs >= 4000);
  }
});

test("notices sit bottom right on every screen, at most three at once (D9); undo lasts 5 seconds (D8)", () => {
  assert.equal(TOAST_LAYOUT.position, "bottom-right");
  assert.equal(TOAST_LAYOUT.visible, 3);
  assert.equal(UNDO_MS, 5000);
});

test("the inline status beside a save button: saving and saved are polite, an error is an alert, idle shows nothing", () => {
  assert.equal(inlineStatusView("idle"), null);
  assert.deepEqual(inlineStatusView("saving"), { role: "status", word: "saving", kind: "info", spinning: true });
  assert.deepEqual(inlineStatusView("saved"), { role: "status", word: "saved", kind: "success", spinning: false });
  assert.deepEqual(inlineStatusView("error"), { role: "alert", word: "error", kind: "error", spinning: false });
});

// ---------- dialog: focus and closing ----------

test("Tab moves forward and wraps from the last control to the first", () => {
  assert.equal(nextFocusIndex(3, 0, false), 1);
  assert.equal(nextFocusIndex(3, 2, false), 0);
});

test("Shift+Tab moves back and wraps from the first control to the last", () => {
  assert.equal(nextFocusIndex(3, 1, true), 0);
  assert.equal(nextFocusIndex(3, 0, true), 2);
});

test("focus outside the dialog (or on the box itself) comes back in at the start or the end", () => {
  assert.equal(nextFocusIndex(3, -1, false), 0);
  assert.equal(nextFocusIndex(3, -1, true), 2);
});

test("a dialog with no control keeps focus on the box", () => {
  assert.equal(nextFocusIndex(0, -1, false), -1);
  assert.equal(nextFocusIndex(0, -1, true), -1);
});

test("a dangerous question starts on the safe button; a neutral one starts on the action", () => {
  assert.equal(initialFocusTarget("danger"), "cancel");
  assert.equal(initialFocusTarget("neutral"), "confirm");
});

test("Escape and a click outside do not close the dialog while the action runs, nor a dialog that must not close", () => {
  assert.equal(canDismiss({ dismissible: true, busy: false }), true);
  assert.equal(canDismiss({ dismissible: true, busy: true }), false);
  assert.equal(canDismiss({ dismissible: false, busy: false }), false);
});

// ---------- the action runs once ----------

function deferred() {
  let resolve!: () => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test("a double click runs the action once", async () => {
  const gate = deferred();
  let calls = 0;
  const states: ActionState[] = [];
  const runner = createActionRunner(
    () => {
      calls += 1;
      return gate.promise;
    },
    { onChange: (s) => states.push(s), toErrorText: () => "x" }
  );
  const first = runner.run();
  const second = runner.run();
  gate.resolve();
  assert.equal(await first, true);
  assert.equal(await second, false);
  assert.equal(calls, 1);
  assert.deepEqual(
    states.map((s) => s.status),
    ["busy", "done"]
  );
});

test("a failed action reports the translated text, never the raw error, and can run again", async () => {
  let fail = true;
  const states: ActionState[] = [];
  const runner = createActionRunner(
    async () => {
      if (fail) throw new Error("upstream provider 502");
    },
    { onChange: (s) => states.push(s), toErrorText: () => "No se pudo completar." }
  );
  assert.equal(await runner.run(), false);
  assert.deepEqual(states.at(-1), { status: "error", error: "No se pudo completar." });
  fail = false;
  assert.equal(await runner.run(), true);
  assert.deepEqual(states.at(-1), { status: "done", error: null });
});

test("the runner hands each state as a new object", async () => {
  const states: ActionState[] = [];
  const runner = createActionRunner(async () => undefined, { onChange: (s) => states.push(s), toErrorText: () => "" });
  await runner.run();
  assert.notEqual(states[0], states[1]);
});

// ---------- error text: translated, never raw ----------

test("a known error code becomes its translated text", () => {
  const code = Object.keys(es.apiErrors)[0];
  assert.equal(feedbackErrorText(es, code), (es.apiErrors as Record<string, string>)[code]);
  assert.equal(feedbackErrorText(es, { error: code }), (es.apiErrors as Record<string, string>)[code]);
});

test("an unknown code or a raw server message never reaches the screen", () => {
  assert.equal(feedbackErrorText(es, "upstream_provider_quota"), es.feedback.genericError);
  assert.equal(feedbackErrorText(es, { error: "Evolution API timeout" }), es.feedback.genericError);
  assert.equal(feedbackErrorText(es, new Error("OpenRouter 500")), es.feedback.genericError);
  assert.equal(feedbackErrorText(es, undefined), es.feedback.genericError);
});

test("a failed network request says to check the connection", () => {
  assert.equal(feedbackErrorText(es, new TypeError("Failed to fetch")), es.feedback.networkError);
  assert.equal(feedbackErrorText(en, new TypeError("Load failed")), en.feedback.networkError);
});

// ---------- layers ----------

test("a dialog opens above a side panel, and a notice above a dialog", () => {
  assert.ok(LAYER.dialog > LAYER.panel);
  assert.ok(LAYER.toast > LAYER.dialog);
});

// ---------- texts for the decisions the groups will use ----------

test("the texts for D6, D7 and D8 exist in both languages, with their placeholders", () => {
  for (const t of [es, en]) {
    assert.match(t.agenda.confirmVisitTitle, /\{time\}/);
    assert.ok(t.agenda.confirmVisitMessage && t.agenda.confirmVisitAction);
    assert.match(t.agenda.moveVisitTitle, /\{time\}/);
    assert.match(t.agenda.moveVisitTitleDate, /\{date\}/);
    assert.ok(t.agenda.moveVisitMessage && t.agenda.moveVisitAction);
    assert.match(t.feedback.cartItemRemoved, /\{name\}/);
    assert.match(t.feedback.removeFromCartLabel, /\{name\}/);
    assert.ok(t.feedback.clearCartTitle && t.feedback.clearCartMessage && t.feedback.clearCartAction);
    assert.match(t.confirmUi.deleteNamedTitle, /\{name\}/);
  }
});

test("the action buttons never say only yes, OK or accept", () => {
  const labels = [es.agenda.confirmVisitAction, es.agenda.moveVisitAction, es.feedback.clearCartAction];
  for (const label of labels) assert.doesNotMatch(label, /^(s[ií]|ok|aceptar)$/i);
});
