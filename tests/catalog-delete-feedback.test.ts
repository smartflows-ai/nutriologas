// tests/catalog-delete-feedback.test.ts
// Catalog and content part of plan .claude/plans/confirmaciones-ui.plan.md (group D).
// Deleting a product or service, a carousel image, a FAQ or a campaign asks in the danger tone, names the thing,
// says what really happens (checked against the DELETE routes), shows a failure inside the dialog, and reports
// through notify. Reads the source (no database). Run with: npx tsx --test tests/catalog-delete-feedback.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { es } from "../src/i18n/es";
import { en } from "../src/i18n/en";

const ROOT = path.join(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

const PRODUCTS = read("src/app/admin/productos/page.tsx");
const CAROUSEL = read("src/app/admin/carrusel/page.tsx");
const FAQ = read("src/app/admin/faq/page.tsx");
const CAMPAIGNS = read("src/app/admin/social-campaign/page.tsx");

/** The askFirst({...}) call that deletes, from its opening to the action's DELETE. */
function deleteQuestion(code: string): string {
  const start = code.indexOf("askFirst({");
  assert.ok(start >= 0, "the screen asks with useConfirm (askFirst)");
  return code.slice(start, start + 1400);
}

const SCREENS = [
  { name: "products", code: PRODUCTS, action: /deleteServiceAction|deleteProductAction/, consequence: /products\.modal\.deleteConsequence/ },
  { name: "carousel", code: CAROUSEL, action: /deleteImageAction/, consequence: /carousel\.deleteConsequence/ },
  { name: "faq", code: FAQ, action: /deleteFaqAction/, consequence: /faq\.deleteConsequence/ },
  { name: "campaigns", code: CAMPAIGNS, action: /deleteCampaignAction/, consequence: /social\.deleteConsequence/ },
];

for (const screen of SCREENS) {
  test(`${screen.name}: deleting asks in the danger tone, names the thing and says its consequence`, () => {
    assert.doesNotMatch(screen.code, /ConfirmModal/);
    assert.match(screen.code, /useConfirm\(\)/);
    const ask = deleteQuestion(screen.code);
    assert.match(ask, /tone: "danger"/);
    assert.match(ask, screen.action);
    assert.match(ask, screen.consequence);
    assert.match(ask, /method: "DELETE"/, "the dialog runs the delete: busy, and the error inside");
    assert.match(ask, /if \(!res\.ok\) throw/, "a refused delete is not reported as done");
  });

  test(`${screen.name}: results go through notify, never a raw server text`, () => {
    assert.match(screen.code, /from ["']@\/components\/ui\/feedback\/notify["']/);
    assert.doesNotMatch(screen.code, /d\.error \?\?|data\.error \|\|/);
  });
}

test("products: a named question, and the button says service or product by the item's type", () => {
  assert.match(deleteQuestion(PRODUCTS), /deleteNamedTitle/);
  assert.match(PRODUCTS, /itemType === "SERVICE" \? t\.confirmUi\.deleteServiceAction : t\.confirmUi\.deleteProductAction/);
  assert.match(PRODUCTS, /deleted === "soft"/, "a hidden item says it was hidden, not deleted");
});

test("faq and campaigns name the thing; an image without a description gets its own question", () => {
  assert.match(deleteQuestion(FAQ), /deleteNamedTitle/);
  assert.match(deleteQuestion(CAMPAIGNS), /deleteNamedTitle/);
  assert.match(deleteQuestion(CAROUSEL), /deleteImageTitle/);
});

test("campaigns: no hand-made windows or notices with fixed colors", () => {
  assert.doesNotMatch(CAMPAIGNS, /setNotif|confirmDelete|fixed inset-0|role="dialog"/);
  assert.match(CAMPAIGNS, /<Dialog\b/, "the post detail is the shared window");
  assert.match(CAMPAIGNS, /feedbackErrorText/);
});

test("icon-only delete buttons have a label", () => {
  assert.match(CAROUSEL, /aria-label=\{t\.confirmUi\.deleteImageAction\}/);
  assert.match(FAQ, /aria-label=\{t\.confirmUi\.deleteFaqAction\}/);
  assert.match(CAMPAIGNS, /aria-label=\{t\.confirmUi\.deleteCampaignAction\}/);
});

test("the new texts exist in both languages", () => {
  for (const dict of [es, en]) {
    for (const key of ["deleteServiceAction", "deleteProductAction", "deleteImageAction", "deleteImageTitle", "deleteFaqAction", "deleteCampaignAction"] as const) {
      assert.ok(dict.confirmUi[key].trim(), key);
    }
    assert.match(dict.confirmUi.deletedNamed, /\{name\}/);
    assert.match(dict.confirmUi.hiddenNamed, /\{name\}/);
    assert.ok(dict.crm.products.modal.deleteConsequence.trim());
    assert.ok(dict.crm.carousel.deleteConsequence.trim());
    assert.ok(dict.crm.faq.deleteConsequence.trim());
    assert.ok(dict.crm.social.deleteConsequence.trim());
  }
});
