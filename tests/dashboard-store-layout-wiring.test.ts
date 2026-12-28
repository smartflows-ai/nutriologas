// Guard: the store row shows five tiles in one row from desktop, its order label is not the
// "to prepare" count, and the phone header keeps the admin menu button clear of the title.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("the store tiles use the five-column row from lg", () => {
  const shared = readFileSync("src/components/crm/dashboard/shared.ts", "utf8");
  const store = readFileSync("src/components/crm/dashboard/StoreSection.tsx", "utf8");
  assert.match(shared, /TILES_FIVE = "grid grid-cols-2 lg:grid-cols-5 gap-4 mb-4"/);
  assert.match(store, /className=\{TILES_FIVE\}/);
});

test("the sold-orders tile has its own label, separate from orders to prepare", () => {
  const store = readFileSync("src/components/crm/dashboard/StoreSection.tsx", "utf8");
  assert.match(store, /label=\{d\.soldOrders\}/);
  for (const file of ["src/i18n/es.ts", "src/i18n/en.ts", "src/i18n/types.ts"]) {
    assert.match(readFileSync(file, "utf8"), /soldOrdersHint/, `${file} has soldOrdersHint`);
  }
});

test("the dashboard reserves a sticky band under the phone menu button", () => {
  const page = readFileSync("src/app/admin/dashboard/page.tsx", "utf8");
  assert.match(page, /md:hidden sticky top-0 z-30/);
});

test("visit series avoid the dark brand tint in the status and returning charts", () => {
  const visits = readFileSync("src/components/crm/dashboard/VisitsSection.tsx", "utf8");
  assert.match(visits, /key: "confirmed", label: d\.statusConfirmed, color: BRAND_SOFT/);
  assert.match(visits, /key: "returning", label: subject\.returning, color: BRAND_MID, look: "outline"/);
});
