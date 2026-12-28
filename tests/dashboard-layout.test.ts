// Which dashboard blocks each business sees, from its profile, never from the vertical's name on screen.
import test from "node:test";
import assert from "node:assert/strict";
import { dashboardBlocks } from "../src/lib/dashboard/layout";

const blocks = (vertical: string, isBookingEnabled = true, hasWhatsApp = true) =>
  dashboardBlocks({ vertical, isBookingEnabled, hasWhatsApp });

test("a clinic sees visits and modality, and nothing of a store", () => {
  const b = blocks("HEALTH");
  assert.equal(b.booking, true);
  assert.equal(b.store, false);
  assert.equal(b.modality, true);
  assert.equal(b.species, false);
});

test("veterinary and pet care see species, travel sees lead time", () => {
  assert.equal(blocks("VETERINARY").species, true);
  assert.equal(blocks("PET_CARE").species, true);
  assert.equal(blocks("TOURISM").leadTime, true);
  assert.equal(blocks("TRAVEL").leadTime, true);
  assert.equal(blocks("SERVICES").leadTime, false);
});

test("a store sees sales, and visits only when bookings are on", () => {
  assert.equal(blocks("ECOMMERCE", false).store, true);
  assert.equal(blocks("ECOMMERCE", false).booking, false);
  assert.equal(blocks("GENERAL", true).booking, true);
});

test("without bookings no visit block shows, whatever the vertical", () => {
  const b = blocks("VETERINARY", false);
  assert.equal(b.booking, false);
  assert.equal(b.species, false);
});

test("the WhatsApp block needs a connected line", () => {
  assert.equal(blocks("HEALTH", true, false).whatsapp, false);
});
