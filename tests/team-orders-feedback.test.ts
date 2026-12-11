// tests/team-orders-feedback.test.ts
// Team, orders and credits part of plan .claude/plans/confirmaciones-ui.plan.md (group E).
// The temporary password closes only with its button; the questions that existed (reset, deactivate, cancel an
// order) move to the shared dialog and show a failure inside it; no window blocks the screen to say "done"; the
// assistant's errors are shown translated (H4). None of these actions sends a message, so no question is added.
// Reads the source (no database). Run with: npx tsx --test tests/team-orders-feedback.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { es } from "../src/i18n/es";
import { en } from "../src/i18n/en";

const ROOT = path.join(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

const TEMP = read("src/components/admin/team/TempPasswordDialog.tsx");
const TEAM = read("src/components/admin/team/TeamManager.tsx");
const USE_TEAM = read("src/components/admin/team/useTeam.ts");
const STAFF_WA = read("src/components/admin/team/StaffWhatsappField.tsx");
const ORDER = read("src/app/admin/pedidos/[id]/OrderStatusSelect.tsx");
const CREDITS = read("src/components/admin/CreditsDrawer.tsx");
const CHAT = read("src/components/chat/ChatAssistant.tsx");

test("the temporary password is the shared Dialog as an alertdialog that only its button closes", () => {
  assert.match(TEMP, /<Dialog\b/);
  assert.match(TEMP, /role="alertdialog"/);
  assert.match(TEMP, /dismissible=\{false\}/);
  assert.match(TEMP, /initialFocusRef=\{doneRef\}/);
  assert.doesNotMatch(TEMP, /fixed inset-0|text-red-\d/);
});

test("team: reset and deactivate keep their question on the shared dialog, busy, with the error inside", () => {
  assert.doesNotMatch(TEAM, /ConfirmModal/);
  const dialog = TEAM.slice(TEAM.indexOf("<ConfirmDialog"));
  const props = dialog.slice(0, 900);
  assert.match(props, /busy=\{isBusy\}/);
  assert.match(props, /error=\{pendingError\}/);
  assert.match(props, /tone=\{isResetPending \? "neutral" : "danger"\}/);
});

test("team: no old toast, errors are translated with feedbackErrorText, never the raw answer", () => {
  for (const code of [TEAM, USE_TEAM, STAFF_WA]) {
    assert.doesNotMatch(code, /@\/hooks\/useToast/);
    assert.doesNotMatch(code, /translateApiError/);
  }
  assert.match(USE_TEAM, /feedbackErrorText\(t, /);
  assert.match(TEAM, /notify\.success\(/);
});

test("the staff WhatsApp field shows its result beside the button", () => {
  assert.match(STAFF_WA, /from ["']@\/components\/ui\/feedback\/useAction["']/);
  assert.match(STAFF_WA, /<InlineStatus\b/);
});

test("orders: no window that only says done; cancelling still asks, with the error inside; no raw server text", () => {
  assert.doesNotMatch(ORDER, /notificationState|fixed inset-0|ConfirmModal|data\.error \?\?/);
  assert.match(ORDER, /useConfirm\(\)/);
  const ask = ORDER.slice(ORDER.indexOf("askFirst({"), ORDER.indexOf("askFirst({") + 700);
  assert.match(ask, /tone: "danger"/);
  assert.match(ask, /cancelOrderAction/);
  assert.match(ask, /cancelLabel: t\.feedback\.back/, "the way out is not called Cancel next to Cancel order");
  assert.match(ask, /action:/);
  assert.match(ORDER, /notify\.success\(/);
  assert.match(ORDER, /feedbackErrorText\(t, /);
});

test("credits and the assistant use notify, not the toast library", () => {
  for (const code of [CREDITS, CHAT]) {
    assert.doesNotMatch(code, /from ["']sonner["']/);
    assert.match(code, /from ["']@\/components\/ui\/feedback\/notify["']/);
  }
});

test("the assistant no longer swallows its errors (H4)", () => {
  assert.doesNotMatch(CHAT, /\.catch\(\(\) => \{\}\)/);
  assert.doesNotMatch(CHAT, /translateApiError/);
  assert.match(CHAT, /creditStatusError/, "a failed balance read is said once");
  assert.match(CHAT, /content: feedbackErrorText\(t, err\)/, "a failed reply says why, translated");
});

test("the new text exists in both languages", () => {
  for (const dict of [es, en]) assert.ok(dict.crm.credits.statusLoadError.trim());
});
