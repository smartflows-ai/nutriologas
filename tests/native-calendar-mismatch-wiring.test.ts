// tests/native-calendar-mismatch-wiring.test.ts
// Ticket #245, D2: the pieces are wired and the warning can only warn. The agenda route marks the visits from the facts
// of the range read; the real lookup only reads; the screen shows the warning for visits made in the app.
// Run with: npx tsx --test tests/native-calendar-mismatch-wiring.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (path: string): string => readFileSync(join(process.cwd(), path), "utf8").replace(/\r\n/g, "\n");

test("the agenda route marks the visits with the facts of the range read", () => {
  const route = read("src/app/api/appointments/route.ts");
  assert.match(route, /const \{ items: fetched, eventMarks, eventFacts \} = await fetchExternalAgenda\(/);
  assert.match(route, /withNativeMismatches\(tenantId, formattedNative, eventFacts\)/);
});

test("the lookup only reads: no write to Google is imported or called", () => {
  const sync = read("src/lib/native-calendar-mismatch-sync.ts");
  assert.match(sync, /import \{ getCalendarEvent \} from "@\/lib\/google-calendar"/);
  assert.doesNotMatch(sync, /updateCalendarEvent|patchCalendarEvent|createCalendarEvent|deleteCalendarEvent|setCalendarEventColor|method: "(POST|PATCH|PUT|DELETE)"/);
  const marks = read("src/lib/native-calendar-mismatch-marks.ts");
  assert.doesNotMatch(marks, /fetch\(|prisma|google-calendar/);
});

test("the range read keeps the facts of the primary calendar's events only, before any row is hidden", () => {
  const source = read("src/lib/external-calendar.ts");
  const start = source.indexOf("function primaryEventFacts(");
  const body = source.slice(start, source.indexOf("\n}\n", start));
  assert.match(body, /if \(!event\?\.onPrimary\) return \[\]/);
  assert.match(source, /eventFacts: primaryEventFacts\(google\)/);
});

test("the screen shows the warning for a visit made in the app that is not deleted", () => {
  const parts = read("src/components/admin/appointments/VisitParts.tsx");
  assert.match(parts, /appt\.source === "native" && !isDeleted \? appt\.calendarMismatch : undefined/);
});
