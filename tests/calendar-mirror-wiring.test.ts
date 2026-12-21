// tests/calendar-mirror-wiring.test.ts
// The busy-time lookup must drop the mirror events of visits made in the app for BOTH calendars. Google and Outlook
// each have their own branch in calendar-sync.ts; if one of them loses the call, its visits block twice again.
// Run with: npx tsx --test tests/calendar-mirror-wiring.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The file has CRLF line endings on Windows: normalize so the function boundaries ("\n}\n") are found.
const source = readFileSync(join(process.cwd(), "src/lib/calendar-sync.ts"), "utf8").replace(/\r\n/g, "\n");

function fetchExternalBusyBody(): string {
  const start = source.indexOf("async function fetchExternalBusy(");
  const end = source.indexOf("\n}\n", start);
  assert.ok(start >= 0 && end > start, "fetchExternalBusy must exist");
  return source.slice(start, end);
}

test("the Google branch drops the mirrors of visits made in the app before it builds the busy stretches", () => {
  const body = fetchExternalBusyBody();
  assert.match(body, /mirrorsOrNone\(tenantId, "GOOGLE", fetched\)/);
  assert.match(body, /withoutMirroredEvents\(fetched, /);
});

test("the Outlook branch drops the mirrors too: the same double count would happen there", () => {
  const body = fetchExternalBusyBody();
  assert.match(body, /mirrorsOrNone\(tenantId, "MICROSOFT", fetchedMicrosoft\)/);
  assert.match(body, /withoutMirroredEvents\(fetchedMicrosoft, /);
});

test("the mirror lookup only counts live visits of this provider, never deleted or cancelled ones", () => {
  const start = source.indexOf("async function mirrorsOrNone(");
  const body = source.slice(start, source.indexOf("\n}\n", start));
  assert.match(body, /externalProvider: provider/);
  assert.match(body, /deletedAt: null/);
  assert.match(body, /status: \{ in: \[\.\.\.ACTIVE_APPOINTMENT_STATUSES\] \}/);
});

test("#245: Google drops only the events that keep their visit's exact hour; Outlook still drops by id", () => {
  const start = source.indexOf("async function mirrorsOrNone(");
  const body = source.slice(start, source.indexOf("\n}\n", start));
  assert.match(body, /select: \{ externalEventId: true, bookingChannel: true, appointmentDate: true, durationMinutes: true \}/);
  assert.match(body, /provider === "GOOGLE" \? exactMirroredEventIds\(rows, events\) : mirroredEventIds\(rows\)/);
});
