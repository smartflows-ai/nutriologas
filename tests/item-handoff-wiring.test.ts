// tests/item-handoff-wiring.test.ts
// Run: npx tsx --test tests/item-handoff-wiring.test.ts
// Where the rule for items a person handles applies: the bot and the public website, never the panel.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(path, "utf8").split(String.fromCharCode(13)).join("");

test("the panel's service list offers every bookable service, also the ones a person handles", () => {
  assert.equal(read("src/app/api/appointments/services/route.ts").includes("needsStaff"), false);
});

test("free times are refused for a handled item only to someone outside the team", () => {
  assert.ok(read("src/app/api/appointments/availability/route.ts").includes("needsStaff(product) && !(await isTeamOf(tenant.id))"));
});

test("the panel books before the public rule is reached", () => {
  const source = read("src/app/api/appointments/route.ts");
  assert.ok(source.indexOf("createFromPanel(") < source.indexOf("needsStaff(product)"));
  assert.equal(read("src/lib/panel-appointments-core.ts").includes("needsStaff"), false);
});

test("the booking tools of the bot refuse a handled item before anything else about it", () => {
  for (const path of ["src/app/api/internal/bot/availability/route.ts", "src/app/api/internal/bot/book/route.ts"]) {
    const source = read(path);
    assert.ok(source.includes("needsStaffBody("), path);
    assert.ok(source.indexOf("needsStaff(product)") < source.indexOf("!isBookable(product, bot)"), path);
  }
});

test("money paths refuse a handled item", () => {
  for (const path of ["src/app/api/checkout/route.ts", "src/app/api/orders/route.ts"]) {
    assert.ok(read(path).includes("products.some(needsStaff)"), path);
  }
});

test("moving or cancelling a visit through the bot is unchanged", () => {
  for (const path of ["src/app/api/internal/bot/reschedule/route.ts", "src/app/api/internal/bot/cancel/route.ts"]) {
    assert.equal(read(path).includes("needsStaff"), false, path);
  }
});

test("the help route refuses item_inquiry unless it names an item a person handles", () => {
  const source = read("src/lib/help-handler.ts");
  assert.ok(source.includes('if (reason === "item_inquiry")'));
  assert.ok(source.indexOf("askedItemId(productId)") < source.indexOf("prisma.product.findFirst"));
});
