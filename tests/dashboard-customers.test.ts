// Pure checks of the dashboard's customer and visit filters (the database is not needed to see their shape).
import assert from "node:assert/strict";
import { test } from "node:test";
import { COUNTED_VISIT, countedCustomer, countedVisits, newCustomerWhere } from "../src/lib/dashboard/customers";

const PERIOD = { start: new Date("2026-12-01T06:00:00.000Z"), end: new Date("2026-12-29T06:00:00.000Z") };

test("a counted visit: native, confirmed, or not pending; never an imported unconfirmed pending one by itself", () => {
  const arms = COUNTED_VISIT.OR;
  assert.equal(arms.length, 4);
  assert.deepEqual(arms[0], { bookingChannel: null });
  assert.deepEqual(arms[1], { bookingChannel: { not: "IMPORT" } });
  assert.deepEqual(arms[2], { customerConfirmedAt: { not: null } });
  assert.deepEqual(arms[3], { status: { not: "PENDING" } });
});

test("a customer is left out only when they have live visits and every one of them is an uncounted import", () => {
  const where = countedCustomer("t1");
  assert.equal(where.tenantId, "t1");
  assert.equal(where.role, "CUSTOMER");
  assert.deepEqual(where.NOT, {
    appointments: {
      some: { deletedAt: null },
      every: { OR: [{ deletedAt: { not: null } }, { NOT: COUNTED_VISIT }] },
    },
  });
});

test("a new customer is made in the period with no counted visit before it", () => {
  const where = newCustomerWhere("t1", PERIOD);
  assert.ok(Array.isArray(where.AND));
  const [, rule] = where.AND as Array<Record<string, unknown>>;
  assert.deepEqual(rule.createdAt, { gte: PERIOD.start, lt: PERIOD.end });
  assert.deepEqual(rule.NOT, {
    appointments: { some: { deletedAt: null, ...COUNTED_VISIT, appointmentDate: { lt: PERIOD.start } } },
  });
});

test("the counted visits leave out a pending or confirmed visit from a past day, native or imported alike", () => {
  // 28 December 2026, 15:00 UTC is still 28 December in Mexico City: the cut is 00:00 that day (06:00 UTC).
  const where = countedVisits(new Date("2026-12-28T15:00:00.000Z"), "America/Mexico_City");
  const rules = where.AND as Array<Record<string, unknown>>;
  assert.equal(rules[0], COUNTED_VISIT);
  assert.deepEqual(rules[1], {
    NOT: { status: { in: ["PENDING", "CONFIRMED"] }, appointmentDate: { lt: new Date("2026-12-28T06:00:00.000Z") } },
  });
});
