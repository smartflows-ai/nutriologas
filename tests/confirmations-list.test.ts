// Waiting for confirmation = active visit, reminder sent, no customerConfirmedAt, not released. The Confirmar button
// in Citas now records customerConfirmedAt, so such a visit leaves the list. CONFIRMED stays allowed because the
// bot creates its bookings CONFIRMED before the customer answers. Ticket #219 adds the imported visits that got no
// message (src/lib/confirmation-queue.ts).
// Run: npx tsx --test tests/confirmations-list.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { AWAITING_CONFIRMATION } from "../src/lib/reminders";

const API = path.join(__dirname, "..", "src", "app", "api", "apps", "whatsapp", "confirmations");
const LIST = readFileSync(path.join(API, "route.ts"), "utf8");
const ACTION = readFileSync(path.join(API, "[id]", "route.ts"), "utf8");

test("waiting for confirmation means: active visit, reminder sent, nobody confirmed, not released", () => {
  assert.deepEqual(AWAITING_CONFIRMATION, {
    status: { in: ["PENDING", "CONFIRMED"] },
    confirmationRequestedAt: { not: null },
    customerConfirmedAt: null,
    autoReleasedAt: null,
  });
});

test("the Confirmations list and its actions use one queue: that rule plus the imported visits with no message (#219)", () => {
  for (const [name, src] of [["list", LIST], ["action", ACTION]] as const) {
    assert.match(src, /\.\.\.CONFIRMATION_QUEUE\b/, `${name} route spreads CONFIRMATION_QUEUE`);
    assert.match(src, /queueEntry\(/, `${name} route decides each row with queueEntry`);
    assert.doesNotMatch(src, /customerConfirmedAt: null/, `${name} route has no filter of its own`);
  }
});

test("the server refuses Liberar ahora when the row may not be released, not only the screen (#219)", () => {
  assert.match(ACTION, /action === "release" && !entry\.canRelease/);
  assert.match(ACTION, /confirmation_release_not_allowed/);
});
