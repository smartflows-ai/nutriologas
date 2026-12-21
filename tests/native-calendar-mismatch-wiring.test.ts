// tests/native-calendar-mismatch-wiring.test.ts
// Ticket #245, D2: the pieces are wired and the warning can only warn. The agenda route marks the visits from the facts
// of the range read; the real lookup only reads; the screen shows the warning for visits made in the app.
// Run with: npx tsx --test tests/native-calendar-mismatch-wiring.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { isEditableStatus } from "../src/lib/appointment-admin-rules";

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
  assert.match(parts, /shownNativeMismatch\(appt\)/);
});

test("the calendar's block carries the warning as an icon with an accessible name, in every length and in the month view", () => {
  const block = read("src/components/admin/appointments/calendar/CalendarEventBlock.tsx");
  assert.match(block, /shownNativeMismatch\(row\)/);
  assert.match(block, /nativeMismatchLabel\(/);
  assert.match(block, /import \{[^}]*AlertTriangle[^}]*\} from "lucide-react"/);
  // The compact one-line block (15 minutes, the month view and the all-day row) and the taller one both show it.
  assert.equal((block.match(/<NativeMismatchMark /g) ?? []).length, 2);
  assert.match(block, /role="img"[\s\S]{0,80}aria-label=\{/);
});

test("the card, the panel and the block use one rule for the warning", () => {
  const parts = read("src/components/admin/appointments/VisitParts.tsx");
  assert.match(parts, /shownNativeMismatch\(appt\)/);
  assert.match(parts, /nativeMismatchLabel\(/);
});

test("D3: the two buttons are mounted on a visit made in the app, for the card and the panel, with their own question", () => {
  const page = read("src/app/admin/citas/page.tsx");
  assert.match(page, /nativeFixEventOf\(appt\) \? \(\s*<MismatchFix native event=\{nativeFixEventOf\(appt\)!\}/);
  assert.match(read("src/components/admin/appointments/AppointmentCard.tsx"), /\{mismatchFix\}/);
  assert.match(read("src/components/admin/appointments/calendar/VisitDetail.tsx"), /key === "nativeMismatch" \|\| key === "noEvent"/);
  assert.match(read("src/components/admin/appointments/MismatchFix.tsx"), /native \? tm\.restoreEmailNative : tm\.restoreNoEmail/);
});

test("D5: the guests are told only when a visit made in the app is put back; an imported visit keeps sendUpdates=none", () => {
  const sync = read("src/lib/calendar-import-move-sync.ts");
  assert.match(sync, /patchTimes: async \(token, eventId, range, sendUpdates = "none"\)/);
  assert.match(sync, /sendUpdates,\s*\);/);
  const native = read("src/lib/calendar-native-restore.ts");
  assert.match(native, /\}, "all"\);/);
  assert.doesNotMatch(native, /clearLink/);
});

test("D7: only an edit of the time or the length reads the event first, and a failed read still writes", () => {
  const adapter = read("src/lib/panel-appointments.ts");
  assert.match(adapter, /options\?\.onlyIfMoved \? await eventAlreadyAt\(tenantId, visit, range\) : false/);
  assert.match(adapter, /alreadyThere \? true : await syncCalendarUpdate\(/);
});

test("D6: the button 'Crear el evento de nuevo' shows only on the absent warning, to someone who can move visits, and asks first", () => {
  const page = read("src/app/admin/citas/page.tsx");
  assert.match(page, /recreateEventOffered\(appt, canEdit, calendarAccount\?\.provider === "GOOGLE", new Date\(\)\) \? \([\s\S]{0,260}<RecreateEvent/);
  const button = read("src/components/admin/appointments/RecreateEvent.tsx");
  assert.match(button, /fetch\(`\/api\/appointments\/\$\{visitId\}\/calendar-event`, \{ method: "POST" \}\)/);
  assert.match(button, /role="dialog"/);
  assert.match(button, /aria-modal="true"/);
  assert.match(button, /disabled=\{busy\}/);
  assert.doesNotMatch(button, /\b(green|blue|amber|purple|emerald|indigo|pink|red)-\d{2,3}\b/);
});

test("D6: the route is behind the permission, rate limited, and takes no body", () => {
  const route = read("src/app/api/appointments/[id]/calendar-event/route.ts");
  assert.match(route, /requirePermission\("appointments\.reschedule"\)/);
  assert.match(route, /rateLimited\(/);
  assert.doesNotMatch(route, /req\.json\(|request\.json\(/);
});

test("D6: the link changes with the whole condition and the loser removes its event", () => {
  const sync = read("src/lib/calendar-native-recreate-sync.ts");
  assert.match(sync, /where: \{ id: visit\.id, tenantId, deletedAt: null, status: \{ in: OPEN_STATUSES \}, externalEventId: visit\.externalEventId \}/);
  assert.match(sync, /updateMany\(/);
});

test("D6: the pet is read with the business, and the patient's short link is kept", () => {
  const sync = read("src/lib/calendar-native-recreate-sync.ts");
  assert.match(sync, /prisma\.pet\.findFirst\(\{ where: \{ id: row\.petId, tenantId \}/);
  assert.doesNotMatch(sync, /pet\.findUnique/);
  // The short link /online/<code> redirects to the stored meetUrl, so the code the patient has stays; a new one only when none.
  assert.match(sync, /visit\.meetShortCode \?\? newMeetShortCode\(\)/);
});

test("D8: an imported visit gets its event from its own path; the general guard still refuses it everywhere else", () => {
  const sync = read("src/lib/calendar-native-recreate-sync.ts");
  assert.match(sync, /if \(isImported\(visit\)\) \{\s*const made = await createEventForImportedVisit\(tenantId, details\);/);
  const calendar = read("src/lib/calendar-sync.ts");
  // No guest and no video: the event is the business's.
  assert.match(calendar, /attendeeEmail: "",\s*withMeet: false,/);
  // The one rule "an imported visit never gets an event" stays for create, recover, reopen and import.
  assert.match(calendar, /if \(isImported\(input\)\) return null;/);
  const files = (readdirSync(join(process.cwd(), "src"), { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f));
  const users = files.map((f) => `src/${f}`).filter((f) => read(f).includes("createEventForImportedVisit"));
  assert.deepEqual(users.sort(), ["src/lib/calendar-native-recreate-sync.ts", "src/lib/calendar-sync.ts"]);
  // The link of an imported visit never gets a video call or a short code.
  assert.match(sync, /isImported\(visit\) \|\| details\.modality === "IN_PERSON" \? null : link\.meetLink/);
});

test("D8: the button is mounted beside the 'Sin evento en tu calendario' label, and the imported question has its own text", () => {
  const button = read("src/components/admin/appointments/RecreateEvent.tsx");
  assert.match(button, /imported \? tm\.recreateBodyImported : tm\.recreateBody/);
  for (const lang of ["es", "en"]) assert.match(read(`src/i18n/${lang}.ts`), /recreateBodyImported:/);
});

test("D9: the visit panel shows 'Medio' beside the visit's data (not among the warnings), from one pure rule, with its own texts", () => {
  const panel = read("src/components/admin/appointments/calendar/VisitDetail.tsx");
  assert.match(panel, /const channel = shownBookingChannel\(appt\);/);
  assert.match(panel, /\{channel && \(\s*<p[^>]*>\s*<Inbox[\s\S]{0,400}t\.agenda\.bookingChannel\.label[\s\S]{0,200}t\.agenda\.bookingChannel\[channel\]/);
  // The line sits in the header, before the warnings list.
  assert.ok(panel.indexOf("shownBookingChannel(appt)") < panel.indexOf("warnings.length > 0"));
  assert.ok(panel.indexOf("{channel && (") < panel.indexOf("warnings.length > 0 && ("));
  // Not in the list card or the calendar block (the owner asked for the panel only).
  assert.doesNotMatch(read("src/components/admin/appointments/AppointmentCard.tsx"), /shownBookingChannel/);
  assert.doesNotMatch(read("src/components/admin/appointments/calendar/CalendarEventBlock.tsx"), /shownBookingChannel/);
  for (const lang of ["es", "en"]) {
    const file = read(`src/i18n/${lang}.ts`);
    assert.match(file, /bookingChannel: \{\s*label:[^\n]*\n\s*whatsapp:[^\n]*\n\s*web:[^\n]*\n\s*panel:[^\n]*\n\s*import:/);
  }
});

test("the new link is only written while the visit is still open, with the same statuses the rule calls editable (#245)", () => {
  const sync = readFileSync(new URL("../src/lib/calendar-native-recreate-sync.ts", import.meta.url), "utf8");
  const listed = sync.match(/const OPEN_STATUSES: AppointmentStatus\[\] = \[([^\]]+)\]/);
  assert.ok(listed, "the sync file names the statuses a link may be written on");
  const statuses = listed![1].split(",").map((s) => s.trim().replace(/"/g, "")).filter(Boolean);
  assert.deepEqual(statuses.sort(), ["CONFIRMED", "PENDING"]);
  for (const status of statuses) assert.equal(isEditableStatus(status), true);
  for (const status of ["CANCELLED", "COMPLETED", "NO_SHOW"]) assert.equal(isEditableStatus(status), false);
  assert.match(sync, /where: \{ id: visit\.id, tenantId, deletedAt: null, status: \{ in: OPEN_STATUSES \}, externalEventId: visit\.externalEventId \}/);
});
