// tests/feedback-closing.test.ts
// Closing part of plan .claude/plans/confirmaciones-ui.plan.md (group G): nothing of the old way stays, the
// assignment notice joins the shared stack, the danger color is the token, and unused texts are gone.
// Run with: npx tsx --test tests/feedback-closing.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { es } from "../src/i18n/es";
import { en } from "../src/i18n/en";

const ROOT = path.join(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

test("the old confirm wrapper and the hand-made toast are gone", () => {
  assert.equal(existsSync(path.join(ROOT, "src/components/shared/ConfirmModal.tsx")), false);
  assert.equal(existsSync(path.join(ROOT, "src/hooks/useToast.ts")), false);
  for (const rel of ["src/app/admin/citas/page.tsx", "src/components/admin/import/ImportScreen.tsx"]) {
    const code = read(rel);
    assert.doesNotMatch(code, /ConfirmModal/, rel);
    assert.match(code, /<ConfirmDialog\b/, rel);
  }
});

test("the migrated questions keep their behavior: safe start, busy while it runs", () => {
  const agenda = read("src/app/admin/citas/page.tsx");
  const del = agenda.slice(agenda.indexOf("t.agenda.deleteTitle") - 200, agenda.indexOf("t.agenda.deleteTitle") + 500);
  assert.match(del, /tone="danger"/);
  assert.match(del, /busy=\{updatingId === deleting\.id\}/);
  assert.match(del, /initialFocus="cancel"/);
  const imp = read("src/components/admin/import/ImportScreen.tsx");
  assert.match(imp, /busy=\{table\.phase === "importing"\}/);
  assert.equal(imp.match(/initialFocus="cancel"/g)?.length, 3);
});

const at = (tree: unknown, keyPath: string) =>
  keyPath.split(".").reduce<unknown>((node, key) => (node && typeof node === "object" ? (node as Record<string, unknown>)[key] : undefined), tree);

const REMOVED = [
  "calendarUi",
  "crm.calendar",
  "crm.appearance.savedBtn",
  "crm.business.savedSuccess",
  "crm.business.savedReminders",
  "crm.whatsapp.help.settingsSaved",
  "crm.whatsapp.modalDeleteDesc1",
  "crm.social.modalDeleteTitle",
  "crm.social.modalDeleteDesc1",
  "crm.social.modalDeleteDesc2",
  "crm.social.unexpectedError",
  "crm.social.deleteError",
  "crm.waRisk.saved",
  "crm.waRisk.saveError",
  "crm.products.modal.deleteConfirm",
  "crm.carousel.deleteConfirm",
  "crm.faq.deleteConfirm",
  "crm.assistant.chat.error",
  "agenda.toastUpdateError",
  "agenda.toastUpdateErrorNet",
  "integrationsUi.errorTitle",
  "integrationsUi.disconnectTitle",
  "integrationsUi.disconnectMsg",
  "integrationsUi.confirmDisconnect",
  "integrationsUi.understood",
  "assistantUi.processError",
  "whatsappUi.errorTitle",
  "whatsappUi.savedTitle",
  "whatsappUi.savedMsg",
  "whatsappUi.saveErrorTitle",
  "whatsappUi.saveErrorMsg",
  "whatsappUi.deleteError",
  "businessUi.imageUploadError",
  "orderDetail.updated",
  "orderDetail.updateError",
  "orderDetail.updateErrorFallback",
  "team.whatsappSaved",
];

test("texts left unused by the migration are removed in both languages", () => {
  for (const keyPath of REMOVED) {
    assert.equal(at(es, keyPath), undefined, `es.${keyPath}`);
    assert.equal(at(en, keyPath), undefined, `en.${keyPath}`);
  }
});

test("the assignment notice joins the shared stack and keeps its behavior", () => {
  const code = read("src/components/admin/whatsapp/AssignmentToaster.tsx");
  assert.match(code, /notify\.custom\(/);
  assert.doesNotMatch(code, /\bfixed\b|z-\[/, "no corner or layer of its own: it shares the notices' stack");
  assert.match(code, /const VISIBLE_MS = 15_000;/);
  assert.match(code, /aria-label=\{[^}]*dismissNotice\}/);
  assert.match(code, /help\.openChat/);
  const notify = read("src/components/ui/feedback/notify.tsx");
  assert.match(notify, /custom: \(/);
});

const DANGER_FILES = [
  "src/components/admin/ReminderMessagesCard.tsx",
  "src/app/admin/apariencia/page.tsx",
  "src/app/admin/carrusel/page.tsx",
  "src/app/admin/faq/page.tsx",
  "src/app/admin/social-campaign/page.tsx",
  "src/app/admin/apps/page.tsx",
  "src/components/admin/team/TeamManager.tsx",
];

test("errors and destructive buttons use the danger token, not a fixed red", () => {
  for (const rel of DANGER_FILES) assert.doesNotMatch(read(rel), /\b(text|bg|border)-(red|rose)-\d{2,3}\b/, rel);
  // Products keeps only its low-stock badge, which is a state and not an error.
  const products = read("src/app/admin/productos/page.tsx");
  const reds = products.match(/\b(text|bg|border)-(red|rose)-\d{2,3}\b/g) ?? [];
  assert.deepEqual(Array.from(new Set(reds)).sort(), ["bg-red-100", "text-red-700"]);
});

test("the cart quantity buttons say what they do", () => {
  const cart = read("src/app/(public)/carrito/page.tsx");
  assert.match(cart, /aria-label=\{fill\(t\.feedback\.decreaseQuantityLabel, \{ name: item\.name \}\)\}/);
  assert.match(cart, /aria-label=\{fill\(t\.feedback\.increaseQuantityLabel, \{ name: item\.name \}\)\}/);
  for (const dict of [es, en]) {
    assert.match(dict.feedback.decreaseQuantityLabel, /\{name\}/);
    assert.match(dict.feedback.increaseQuantityLabel, /\{name\}/);
  }
});

test("the guide records the wave's decisions and no longer mentions the old pieces", () => {
  const guide = read(".claude/rules/newaigent/ui-tenant.md");
  assert.match(guide, /askFirst/);
  assert.match(guide, /`role` goes first/);
  assert.match(guide, /D11/);
  assert.doesNotMatch(guide, /ConfirmModal|useToast/);
  assert.doesNotMatch(read("docs/STATUS.md"), /fix\/219-import-freeze`, not merged yet/);
});
