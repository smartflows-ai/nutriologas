// Ticket #225: the agenda calendar view. Pure rules are tested in agenda-wall-time, agenda-range and
// agenda-event-look; this file checks how the screen is wired to them and to the owner's decisions.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const dir = join(process.cwd(), "src/components/admin/appointments/calendar");
const read = (file: string) => readFileSync(join(dir, file), "utf8");
const calendar = read("AgendaCalendar.tsx");
const data = read("useAgendaRange.ts");
const page = readFileSync(join(process.cwd(), "src/app/admin/citas/page.tsx"), "utf8");
const pkg = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8"));

test("only FullCalendar's MIT packages: no Premium plugin, no license key", () => {
  const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).filter((d) => d.startsWith("@fullcalendar/"));
  assert.deepEqual(deps.sort(), ["@fullcalendar/core", "@fullcalendar/daygrid", "@fullcalendar/interaction", "@fullcalendar/react", "@fullcalendar/timegrid"]);
  for (const file of readdirSync(dir)) {
    const source = read(file);
    assert.doesNotMatch(source, /@fullcalendar\/(resource|timeline|scrollgrid|adaptive|premium)/, file);
    assert.doesNotMatch(source, /schedulerLicenseKey/, file);
  }
});

test("the calendar runs on the business's wall clock, never the browser's zone", () => {
  assert.match(calendar, /timeZone="UTC"/);
  assert.match(calendar, /now=\{wallNow\}/);
  assert.match(calendar, /const wallNow = useCallback\(\(\) => wallOf\(new Date\(\), zone\), \[zone\]\)/);
  assert.match(calendar, /start: wallOf\(row\.appointmentDate, zone\)/);
  assert.match(calendar, /end: wallEndOf\(row\.appointmentDate, row\.durationMinutes, zone\)/);
  assert.match(calendar, /useBusinessTimeZone\(\)/);
});

test("all-day events go to the all-day row with their own dates", () => {
  assert.match(calendar, /if \(row\.allDay\) return \{ \.\.\.common, allDay: true, start: row\.allDay\.start, end: row\.allDay\.endExclusive \}/);
});

test("each block's color and word come from lookOf (the card's facts), not the stored status", () => {
  assert.match(calendar, /const look = lookOf\(row\)/);
  assert.doesNotMatch(calendar, /STATUS_STYLE\[/);
});

test("the calendar reads a range with the page's filters and hands the counts and rows to the page", () => {
  assert.match(data, /new URLSearchParams\(\{ from, to, status \}\)/);
  assert.match(calendar, /onData\(\{ counts: data\.counts, items: data\.items \}\)/);
  assert.match(page, /setCounts\(data\.counts\)/);
});

test("it refreshes itself at most once a minute, only while visible, never while paused", () => {
  assert.match(data, /export const AUTO_REFRESH_MS = 60_000;/);
  assert.match(data, /document\.visibilityState !== "visible" \|\| pausedRef\.current/);
  assert.match(data, /Date\.now\(\) - lastReadRef\.current < AUTO_REFRESH_MS/);
  assert.match(page, /paused=\{Boolean\(formTarget \|\| deleting \|\| restoring \|\| editingNotesId\)\}/);
});

test("a cut answer is said on screen, not only in the response", () => {
  assert.match(calendar, /data\?\.truncated &&/);
  assert.match(calendar, /t\.agenda\.calendarView\.truncated/);
});

test("touch: a long press picks a visit up, so a swipe scrolls", () => {
  assert.match(calendar, /eventLongPressDelay=\{LONG_PRESS_MS\}/);
  assert.match(calendar, /selectLongPressDelay=\{LONG_PRESS_MS\}/);
});

test("the page opens on the week, on the day for phones, and loads the calendar only in the browser", () => {
  assert.match(page, /useState<AgendaViewName>\("timeGridWeek"\)/);
  assert.match(page, /if \(window\.matchMedia\(PHONE_QUERY\)\.matches\) setAgendaView\("timeGridDay"\)/);
  assert.match(page, /dynamic\(\(\) => import\("@\/components\/admin\/appointments\/calendar\/AgendaCalendar"\), \{ ssr: false \}\)/);
});

test("the list reads its month only in the list view; the calendar reads its own range", () => {
  assert.match(page, /if \(!isList\) return;/);
});

test("tapping an empty time opens Nueva cita there, only for people who may book", () => {
  assert.match(page, /onCreateAt=\{canBook && isBookingEnabled \? \(slot\) => setFormTarget\(\{ mode: "create", slot \}\) : undefined\}/);
});

test("the detail panel closes when its row leaves the answer, so the refresh is never left off (arch review)", () => {
  assert.match(calendar, /if \(openId && data && !data\.items\.some\(\(row\) => row\.id === openId\)\) setOpenId\(null\);/);
});

test("the calendar scrolls to the opening hour once the hours arrive (scrollTime is read only at mount)", () => {
  assert.match(calendar, /calendarRef\.current\?\.getApi\(\)\.scrollToTime\(earliestOpening\(hours\)\)/);
});

test("the period title gets a capital on its first letter only", () => {
  assert.match(calendar, /title\.charAt\(0\)\.toUpperCase\(\) \+ title\.slice\(1\)/);
  assert.doesNotMatch(calendar, /capitalize/);
});

test("the detail panel takes the focus, gives it back and holds the page still", () => {
  const sheet = read("VisitSheet.tsx");
  // Without scrolling the page behind, on open or on close (owner, 2026-12-20: the page jumped when a visit opened).
  assert.match(sheet, /dialogRef\.current\?\.focus\(\{ preventScroll: true \}\)/);
  assert.match(sheet, /before\?\.focus\(\{ preventScroll: true \}\)/);
  const top = read("useTopDialog.ts");
  assert.match(top, /\?\.focus\(\{ preventScroll: true \}\);\n/);
  assert.match(top, /before\?\.focus\(\{ preventScroll: true \}\)/);
  assert.match(sheet, /document\.body\.style\.overflow = "hidden"/);
});

test("like Google Calendar (owner, #225): a day number opens that day, the date survives Lista, Día shows the word", () => {
  assert.match(calendar, /\bnavLinks\b/);
  assert.match(calendar, /onNavigate\(arg\.view\.type as CalendarViewName, wallDateKeyOf\(arg\.view\.currentStart\)\)/);
  assert.match(calendar, /initialDate=\{initialDate\}/);
  assert.match(page, /initialDate=\{calendarDate\}/);
  assert.match(calendar, /showWord=\{arg\.view\.type === "timeGridDay"\}/);
});

test("Mes shows only its month, so its counts equal the list's month (owner, #225)", () => {
  assert.match(calendar, /showNonCurrentDates=\{false\}/);
});

test("a Confirmed block keeps a neutral ring in dark mode, whatever the business color (arch review)", () => {
  const style = readFileSync(join(process.cwd(), "src/components/admin/appointments/statusStyle.ts"), "utf8");
  assert.match(style, /confirmed: \{[\s\S]*?block: "[^"]*dark:ring-1 dark:ring-inset dark:ring-gray-500"/);
});

test("part 3: only an active visit of the app that has not started moves, and only with permission to reschedule", () => {
  const cal = readFileSync(join(process.cwd(), "src/components/admin/appointments/calendar/AgendaCalendar.tsx"), "utf8");
  assert.match(cal, /editable: canMove && isMovableLook\(look\) && !row\.allDay && new Date\(row\.appointmentDate\)\.getTime\(\) > Date\.now\(\)/);
  assert.match(cal, /const allowDrop = useCallback\(\(span: DateSpanApi\) => !span\.allDay/);
  const page = readFileSync(join(process.cwd(), "src/app/admin/citas/page.tsx"), "utf8");
  assert.match(page, /canMove=\{canEdit\}/);
  assert.match(page, /canOverbook=\{canOverbook\}/);
});

test("part 3: while dragging or asking, the events on screen are held and the refresh waits (arch)", () => {
  const cal = readFileSync(join(process.cwd(), "src/components/admin/appointments/calendar/AgendaCalendar.tsx"), "utf8");
  assert.match(cal, /events=\{held \?\? shownEvents\}/);
  assert.match(cal, /eventDragStart=\{holdEvents\}/);
  assert.match(cal, /eventResizeStart=\{holdEvents\}/);
  assert.match(cal, /paused: paused \|\| openId !== null \|\| pick !== null \|\| held !== null/);
  // A cancelled question puts the visit back; a refused drop too.
  assert.match(cal, /const cancelDrag = \(\) => \{\s*revertRef\.current\?\.\(\);/);
  assert.match(cal, /if \(!change\.ok\) \{\s*revert\(\);/);
});

test("part 3: the question promises WhatsApp and the calendar's email only through dragLinesOf; overbook only with permission", () => {
  const dialog = readFileSync(join(process.cwd(), "src/components/admin/appointments/calendar/DragConfirm.tsx"), "utf8");
  assert.match(dialog, /const lines = dragLinesOf\(pending\.kind, pending\.notices, \{\s*choosingOtherTime: alternatives !== null && alternatives\.length > 0,/);
  assert.match(dialog, /\{lines\.backToScheduled && \(/);
  const cal = readFileSync(join(process.cwd(), "src/components/admin/appointments/calendar/AgendaCalendar.tsx"), "utf8");
  assert.match(cal, /wasAsked: look === "confirmed" \|\| look === "waiting"/);
  assert.match(dialog, /\{lines\.whatsapp && \(/);
  assert.match(dialog, /setCanOverride\(refusedWithTimes && canOverbook && !override\)/);
  assert.match(dialog, /method: "PATCH"/);
});

test("a day number opens that day in Día (hours), never FullCalendar's flat day list", () => {
  const cal = readFileSync(join(process.cwd(), "src/components/admin/appointments/calendar/AgendaCalendar.tsx"), "utf8");
  assert.match(cal, /navLinkDayClick=\{openDay\}/);
  assert.match(cal, /const openDay = useCallback\(\(date: Date\) => calendarRef\.current\?\.getApi\(\)\.changeView\("timeGridDay", date\), \[\]\)/);
});

test("part 3: the calendar's handlers and options stay the same objects across refreshes, so a drop is never lost mid-drag", () => {
  const cal = readFileSync(join(process.cwd(), "src/components/admin/appointments/calendar/AgendaCalendar.tsx"), "utf8");
  assert.match(cal, /views=\{VIEW_OPTIONS\}/);
  assert.match(cal, /moreLinkContent=\{renderMoreLink\}/);
  assert.match(cal, /const holdEvents = useCallback\(\(\) => setHeld\(\(current\) => current \?\? shownEventsRef\.current\), \[\]\)/);
  assert.match(cal, /onDragRefusedRef\.current\(/);
  assert.match(cal, /onMovedRef\.current\(/);
  // No inline arrow handed to FullCalendar.
  const tag = cal.slice(cal.indexOf("<FullCalendar"), cal.indexOf("/>", cal.indexOf("<FullCalendar")));
  assert.doesNotMatch(tag, /=\{\(/);
});

test("a tapped time shows in the form before a service is chosen (owner, 2026-12-20)", () => {
  const form = readFileSync(join(process.cwd(), "src/components/admin/appointments/AppointmentFormPanel.tsx"), "utf8");
  assert.match(form, /\) : v\.time \? \(/);
  assert.match(form, /fill\(t\.agenda\.form\.timeHeld, \{ time: heldTimeText\(v\.time, locale\) \}\)/);
});
