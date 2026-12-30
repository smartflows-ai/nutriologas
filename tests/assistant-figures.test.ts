// The figures the assistant only has to write down: counted by the code over everything, never by the model.
import { test } from "node:test";
import assert from "node:assert/strict";
import { productSales, revenueByDay, serviceTally, statusTally } from "@/lib/ai/figures";

const visit = (service: string, status: string, price: number | null) => ({ service, status, price });

test("each service counts all its visits, with cancellations and missed ones apart from the value", () => {
  const rows = serviceTally([
    visit("Limpieza", "COMPLETED", 900),
    visit("Limpieza", "PENDING", 900),
    visit("Limpieza", "CANCELLED", 900),
    visit("Consulta", "CONFIRMED", null),
    visit("Consulta", "NO_SHOW", null),
    visit("Consulta", "CONFIRMED", null),
    visit("Consulta", "CONFIRMED", null),
  ]);
  assert.deepEqual(rows, [
    { service: "Consulta", booked: 4, kept: 3, cancelled: 0, noShow: 1, value: null },
    { service: "Limpieza", booked: 3, kept: 2, cancelled: 1, noShow: 0, value: 1800 },
  ]);
});

test("statuses are counted", () => {
  assert.deepEqual(statusTally([visit("a", "PENDING", 1), visit("a", "PENDING", 1), visit("a", "CANCELLED", 1)]), { PENDING: 2, CANCELLED: 1 });
});

test("product revenue multiplies the price by the quantity, and ranks by units", () => {
  assert.deepEqual(
    productSales([
      { productId: "b", name: "Barra", quantity: 1, unitPrice: 50 },
      { productId: "b", name: "Barra", quantity: 1, unitPrice: 50 },
      { productId: "a", name: "Proteina", quantity: 5, unitPrice: 100 },
    ], 5),
    [{ name: "Proteina", unitsSold: 5, revenue: 500 }, { name: "Barra", unitsSold: 2, revenue: 100 }],
  );
});

test("revenue is grouped by the business's day, not the server's", () => {
  // 03:00 UTC is still the evening before in Monterrey.
  assert.deepEqual(revenueByDay([{ total: 10, createdAt: new Date("2026-03-02T03:00:00Z") }], "America/Monterrey"), [{ date: "2026-03-01", revenue: 10 }]);
});
