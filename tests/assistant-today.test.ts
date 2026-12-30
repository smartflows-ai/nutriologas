// What the assistant screen shows first: the rows of today and the suggested questions.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dashboardBlocks } from "@/lib/dashboard/layout";
import { getVerticalProfile } from "@/lib/vertical-profile";
import { toolsFor } from "@/lib/ai/tools";
import { SUGGESTION_TOOL, suggestionKeys, todayItems, type TodayCounts } from "@/lib/assistant/today";

const NOTHING: TodayCounts = { visitsToday: 0, unconfirmedTomorrow: 0, helpChats: 0, pendingOrders: 0, lowStock: 0 };
const BUSY: TodayCounts = { visitsToday: 6, unconfirmedTomorrow: 2, helpChats: 1, pendingOrders: 4, lowStock: 3 };
const VERTICALS = ["ECOMMERCE", "GENERAL", "HEALTH", "VETERINARY", "PET_CARE", "TOURISM", "TRAVEL", "SERVICES"];

const blocksOf = (vertical: string, isBookingEnabled: boolean, hasWhatsApp = true) =>
  dashboardBlocks({ vertical, isBookingEnabled, hasWhatsApp });

test("a clinic sees visits, confirmations and chats, never orders or stock", () => {
  const keys = todayItems(blocksOf("HEALTH", true), BUSY).map((item) => item.key);
  assert.deepEqual(keys, ["visitsToday", "unconfirmedTomorrow", "helpChats"]);
});

test("a store without booking sees chats, orders and stock", () => {
  const keys = todayItems(blocksOf("ECOMMERCE", false), BUSY).map((item) => item.key);
  assert.deepEqual(keys, ["helpChats", "pendingOrders", "lowStock"]);
});

test("today's visits show even at zero; the other rows only when there is something", () => {
  assert.deepEqual(todayItems(blocksOf("HEALTH", true), NOTHING).map((i) => i.key), ["visitsToday"]);
  assert.deepEqual(todayItems(blocksOf("ECOMMERCE", false), NOTHING), []);
});

test("without WhatsApp there is no chats row", () => {
  const keys = todayItems(blocksOf("HEALTH", true, false), BUSY).map((item) => item.key);
  assert.ok(!keys.includes("helpChats"));
});

test("each row opens its own screen", () => {
  const hrefs = Object.fromEntries(todayItems(blocksOf("ECOMMERCE", true), BUSY).map((i) => [i.key, i.href]));
  assert.equal(hrefs.visitsToday, "/admin/citas");
  assert.equal(hrefs.helpChats, "/admin/whatsapp");
  assert.equal(hrefs.pendingOrders, "/admin/pedidos?status=PENDING");
  assert.equal(hrefs.lowStock, "/admin/productos");
});

test("a question is never suggested when the business lacks its tool", () => {
  for (const vertical of VERTICALS) {
    for (const booking of [true, false]) {
      for (const counts of [NOTHING, BUSY]) {
        const allowed = new Set(toolsFor(getVerticalProfile(vertical, booking)).map((t) => t.function.name));
        const keys = suggestionKeys(blocksOf(vertical, booking), counts);
        assert.ok(keys.length >= 3 && keys.length <= 4, `${vertical}/${booking}: ${keys.length}`);
        assert.equal(new Set(keys).size, keys.length);
        for (const key of keys) assert.ok(allowed.has(SUGGESTION_TOOL[key]), `${vertical}/${booking}: ${key}`);
      }
    }
  }
});

test("what is waiting is suggested first", () => {
  assert.equal(suggestionKeys(blocksOf("HEALTH", true), BUSY)[0], "confirmations");
  assert.equal(suggestionKeys(blocksOf("ECOMMERCE", false), BUSY)[0], "pendingOrders");
});
