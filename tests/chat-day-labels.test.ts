// tests/chat-day-labels.test.ts
// WhatsApp panel (plan importadas-mover-google, W2; owner, 2026-12-19): the day between messages and the time in the
// chat list, counted on the business's own clock (Tenant.timeZone), the same day for the whole team.
// Run with: npx tsx --test tests/chat-day-labels.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { dayLabelOf, dayStartIndexes, listTimeLabelOf } from "../src/lib/chat-day-labels";
import { clinicDateTime } from "../src/lib/clinic-time";

const ZONE = "America/Bogota";
const WORDS = { today: "Hoy", yesterday: "Ayer" };
const at = (date: string, time: string) => new Date(clinicDateTime(date, time, ZONE));
// Saturday 19 December 2026, 10:00 on the business clock.
const NOW = at("2026-12-19", "10:00");

test("day: today, yesterday, a weekday this week, a full date before", () => {
  assert.equal(dayLabelOf(at("2026-12-19", "08:00"), NOW, ZONE, "es", WORDS), "Hoy");
  assert.equal(dayLabelOf(at("2026-12-18", "22:00"), NOW, ZONE, "es", WORDS), "Ayer");
  assert.equal(dayLabelOf(at("2026-12-14", "09:00"), NOW, ZONE, "es", WORDS), "Lunes");
  assert.equal(dayLabelOf(at("2026-12-12", "09:00"), NOW, ZONE, "es", WORDS), "12 de diciembre de 2026");
  assert.equal(dayLabelOf(at("2026-12-12", "09:00"), NOW, ZONE, "en", { today: "Today", yesterday: "Yesterday" }), "December 12, 2026");
});

test("near midnight the business clock decides, not UTC", () => {
  // 23:30 in the business is already the next day in UTC: it is still "today" there.
  const late = at("2026-12-19", "23:30");
  const sameNight = at("2026-12-19", "23:45");
  assert.equal(dayLabelOf(late, sameNight, ZONE, "es", WORDS), "Hoy");
  assert.equal(dayLabelOf(at("2026-12-18", "23:59"), at("2026-12-19", "00:01"), ZONE, "es", WORDS), "Ayer");
});

test("list: the time today, 'Ayer', the weekday, a short date; nothing without a message", () => {
  assert.equal(listTimeLabelOf(at("2026-12-19", "08:05"), NOW, ZONE, "es", WORDS), "08:05");
  assert.equal(listTimeLabelOf(at("2026-12-18", "08:05"), NOW, ZONE, "es", WORDS), "Ayer");
  assert.equal(listTimeLabelOf(at("2026-12-15", "08:05"), NOW, ZONE, "es", WORDS), "Martes");
  assert.equal(listTimeLabelOf(at("2026-12-01", "08:05"), NOW, ZONE, "es", WORDS), "01/12/26");
  assert.equal(listTimeLabelOf(null, NOW, ZONE, "es", WORDS), "");
  assert.equal(listTimeLabelOf("not a date", NOW, ZONE, "es", WORDS), "");
});

test("separators: one before the first message of each business day, none for an empty chat", () => {
  const messages = [
    { timestamp: at("2026-12-18", "09:00").toISOString() },
    { timestamp: at("2026-12-18", "23:30").toISOString() },
    { timestamp: at("2026-12-19", "00:10").toISOString() },
  ];
  assert.deepEqual(Array.from(dayStartIndexes(messages, ZONE)), [0, 2]);
  assert.deepEqual(Array.from(dayStartIndexes([], ZONE)), []);
});
