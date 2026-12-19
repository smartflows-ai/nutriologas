// tests/shared-spaces.test.ts
// Shared spaces: the data layer with an injected fake database, the product link, and wiring checks that fail if a
// door goes back to its own "is it free" rule or a query forgets the business.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadSpaces, slotChecker } from "../src/lib/slot-check";
import { setProductSpace, spaceSchema } from "../src/lib/spaces";

const read = (path: string): string => readFileSync(path, "utf8");

// ---- Data layer with a fake database ------------------------------------------------------------------------------

interface Call {
  readonly where: Record<string, unknown>;
}
function fakeDb(links: Array<{ resourceId: string; units: number }>, resources: Array<{ id: string; places: number }>) {
  const calls: { links: Call[]; resources: Call[]; deleted: Call[]; created: Array<Record<string, unknown>> } = { links: [], resources: [], deleted: [], created: [] };
  const db = {
    productResource: {
      findMany: async (args: Call) => (calls.links.push(args), links),
      deleteMany: async (args: Call) => (calls.deleted.push(args), { count: 1 }),
      create: async (args: { data: Record<string, unknown> }) => (calls.created.push(args.data), args.data),
    },
    resource: {
      findMany: async (args: Call) => (calls.resources.push(args), resources),
    },
  };
  return { db: db as never, calls };
}

test("a service with no space reads one table and stays on the exclusive lane", async () => {
  const { db, calls } = fakeDb([], []);
  const spaces = await loadSpaces(db, "t1", "p1");
  assert.deepEqual(spaces.service.pools, []);
  assert.equal(calls.resources.length, 0, "no space, no second read");
});

test("the link and the space are read through the business", async () => {
  const { db, calls } = fakeDb([{ resourceId: "r1", units: 1 }], [{ id: "r1", places: 3 }]);
  const spaces = await loadSpaces(db, "t1", "p1");
  assert.deepEqual(spaces.service.pools, [{ resourceId: "r1", units: 1 }]);
  assert.equal(spaces.capacity.get("r1"), 3);
  const where = calls.links[0].where as { product: { tenantId: string }; resource: { tenantId: string } };
  assert.equal(where.product.tenantId, "t1", "a product of another business never links");
  assert.equal(where.resource.tenantId, "t1", "a space of another business never counts");
  assert.equal((calls.resources[0].where as { tenantId: string }).tenantId, "t1");
});

test("a lookup that matched no service uses the exclusive lane and reads nothing", async () => {
  const { db, calls } = fakeDb([{ resourceId: "r1", units: 1 }], [{ id: "r1", places: 3 }]);
  const isFree = await slotChecker(db, "t1", null);
  assert.equal(calls.links.length, 0);
  const busy = [{ start: 0, end: 60000, appointmentId: "a1", pools: [] }];
  assert.equal(isFree(busy, new Date(0), new Date(60000)), false);
});

test("setting a space replaces the link, none removes it, and undefined leaves it alone", async () => {
  const a = fakeDb([], []);
  await setProductSpace(a.db, "t1", "p1", "r1");
  assert.equal(a.calls.deleted.length, 1);
  assert.deepEqual(a.calls.created, [{ productId: "p1", resourceId: "r1", units: 1 }]);

  const b = fakeDb([], []);
  await setProductSpace(b.db, "t1", "p1", null);
  assert.equal(b.calls.deleted.length, 1);
  assert.equal(b.calls.created.length, 0);

  const c = fakeDb([], []);
  await setProductSpace(c.db, "t1", "p1", undefined);
  assert.equal(c.calls.deleted.length, 0);
  assert.equal(c.calls.created.length, 0);
  const where = a.calls.deleted[0].where as { product: { tenantId: string } };
  assert.equal(where.product.tenantId, "t1");
});

test("the space form refuses an empty name, a long one, and places outside 1 to 20", () => {
  assert.equal(spaceSchema.safeParse({ name: "Sillas", places: 3 }).success, true);
  assert.equal(spaceSchema.safeParse({ name: "   ", places: 3 }).success, false);
  assert.equal(spaceSchema.safeParse({ name: "x".repeat(61), places: 3 }).success, false);
  for (const places of [0, -1, 21, 2.5]) assert.equal(spaceSchema.safeParse({ name: "Sillas", places }).success, false, String(places));
});

// ---- Wiring: every door asks the same rule ------------------------------------------------------------------------

const DOORS = [
  "src/app/api/appointments/availability/route.ts",
  "src/app/api/internal/bot/availability/route.ts",
  "src/lib/ai/execute-tool.ts",
  "src/lib/free-slots.ts",
  "src/lib/appointments-service.ts",
  "src/lib/appointments-panel-service.ts",
];

test("every door that decides a free time asks the shared checker, and the old rule is gone", () => {
  for (const file of DOORS) {
    const text = read(file);
    assert.match(text, /slotChecker|slotConflictChecker/, `${file} must ask the shared rule`);
    assert.doesNotMatch(text, /isSlotFree/, `${file} must not use the old rule`);
  }
  assert.doesNotMatch(read("src/lib/calendar-sync.ts"), /export function isSlotFree/);
});

test("the busy list carries the patient and the spaces of each booked visit", () => {
  const text = read("src/lib/calendar-sync.ts");
  assert.match(text, /patientKey: true/);
  assert.match(text, /resources: \{ select: \{ resourceId: true, units: true \} \}/);
});

test("the alternatives of a refused time are looked for with the same service", () => {
  assert.match(read("src/lib/free-slots.ts"), /input\.productId/);
  assert.match(read("src/app/api/internal/bot/book/route.ts"), /productId: product\.id,\s+target: slot\.start/);
  assert.match(read("src/app/api/internal/bot/reschedule/route.ts"), /productId: appointment\.productId/);
  assert.match(read("src/lib/panel-appointments-core.ts"), /productId: product\.id, patientKey/);
});

test("the space routes are owner only and filter by the business from the session", () => {
  for (const file of ["src/app/api/spaces/route.ts", "src/app/api/spaces/[id]/route.ts"]) {
    const text = read(file);
    assert.match(text, /role !== "ADMIN"/, file);
    assert.match(text, /tenantId/, file);
    assert.doesNotMatch(text, /req\.json\(\)\)?\.tenantId|body\.tenantId/, `${file} never reads the business from the request`);
  }
  assert.match(read("src/app/api/spaces/[id]/route.ts"), /spaceInUse/);
});

test("the product routes never pass spaceId to the product row and link it in the same transaction", () => {
  for (const file of ["src/app/api/products/route.ts", "src/app/api/products/[id]/route.ts"]) {
    // Creating goes through the shared createProductRow (src/lib/product-create.ts, plan v13), which links the space
    // in the same transaction; the edit route still does it itself.
    const text = file.endsWith("[id]/route.ts") ? read(file) : read(file) + read("src/lib/product-create.ts");
    assert.match(text, /const \{ spaceId, \.\.\.data \}/, file);
    assert.match(text, /\$transaction/, file);
    assert.match(text, /setProductSpace/, file);
    assert.match(text, /findSpace\(prisma, tenantId, spaceId\)/, file);
  }
});

test("the migration is additive, bounds the numbers, enables row level security and has an exact down", () => {
  const up = read("prisma/sql/39-shared-spaces/up.sql");
  const down = read("prisma/sql/39-shared-spaces/down.sql");
  assert.match(up, /CREATE TABLE "resources"/);
  assert.match(up, /CREATE TABLE "product_resources"/);
  assert.match(up, /"places" BETWEEN 1 AND 20/);
  assert.match(up, /ALTER TABLE "resources" ENABLE ROW LEVEL SECURITY/);
  assert.match(up, /ALTER TABLE "product_resources" ENABLE ROW LEVEL SECURITY/);
  assert.doesNotMatch(up, /ALTER TABLE "(products|appointments|tenants)"/, "no existing table changes");
  assert.doesNotMatch(up, /DROP /);
  assert.match(down, /DROP TABLE "product_resources"/);
  assert.match(down, /DROP TABLE "resources"/);
});

test("every text of the spaces screen exists in both languages", () => {
  const es = read("src/i18n/es.ts");
  const en = read("src/i18n/en.ts");
  for (const key of ["spacesTitle", "spaceField", "spaceNone", "spaceHint", "spaceNameTaken", "spaceInUse", "spaceInvalid", "spaceNameRequired"]) {
    assert.match(es, new RegExp(`${key}:`), `es ${key}`);
    assert.match(en, new RegExp(`${key}:`), `en ${key}`);
  }
});

test("slotCheckers: one read gives the free check and the same-space check of the service (plan bot-libres-primero)", async () => {
  const { slotCheckers } = await import("../src/lib/slot-check");
  const db = {
    productResource: { findMany: async () => [{ resourceId: "room-a", units: 1 }] },
    resource: { findMany: async () => [{ id: "room-a", places: 2 }] },
  } as unknown as Parameters<typeof slotCheckers>[0];
  const { isFree, sharesSpace } = await slotCheckers(db, "t1", "p1");
  const visit = { start: Date.UTC(2026, 11, 19, 10), end: Date.UTC(2026, 11, 19, 11), appointmentId: "a1", pools: [{ resourceId: "room-a", units: 1 }] };
  const start = new Date(Date.UTC(2026, 11, 19, 10, 30));
  const end = new Date(Date.UTC(2026, 11, 19, 11));
  assert.equal(isFree([visit], start, end), true);
  assert.equal(sharesSpace([visit], start, end), true);
});
