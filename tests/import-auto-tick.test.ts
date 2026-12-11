// tests/import-auto-tick.test.ts
// Ticket #219 (D3, D8, D10): a row of "Importar desde tu calendario" ticks itself when it is a visit to come, ready
// to import and on the page the person has open (D10: never a row of another page, which nobody has seen). A row
// the person unticked by hand stays unticked until that row is edited. Past, other-page and failed rows never tick
// themselves.
// Run: npx tsx --test tests/import-auto-tick.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { autoTickable, forgetUntick, rememberToggle, sameIds, withAutoTicks, type AutoTickRow } from "../src/lib/import-auto-tick";

const row = (eventId: string, overrides: Partial<AutoTickRow> = {}): AutoTickRow => ({
  eventId,
  isPast: false,
  state: "ready",
  onPage: true,
  ...overrides,
});
const NONE: ReadonlySet<string> = new Set();
const ids = (set: ReadonlySet<string>) => Array.from(set).sort();

test("a visit to come, ready and on the open page ticks itself", () => {
  assert.equal(autoTickable(row("a")), true);
  assert.deepEqual(ids(withAutoTicks(NONE, [row("a"), row("b")], NONE)), ["a", "b"]);
});

test("past, other-page, incomplete, failed, imported or already-there rows never tick themselves", () => {
  const rows = [
    row("past", { isPast: true }),
    row("other_page", { onPage: false }),
    row("incomplete", { state: "incomplete" }),
    row("failed", { state: "failed" }),
    row("imported", { state: "imported" }),
    row("already", { state: "already" }),
    row("changed", { state: "changed" }),
    row("all_day", { state: "all_day" }),
  ];
  for (const r of rows) assert.equal(autoTickable(r), false, r.eventId);
  assert.deepEqual(ids(withAutoTicks(NONE, rows, NONE)), []);
});

test("a past row ticked by hand stays ticked: the rule only adds", () => {
  const selected = new Set(["past"]);
  assert.deepEqual(ids(withAutoTicks(selected, [row("past", { isPast: true }), row("a")], NONE)), ["a", "past"]);
});

test("a row unticked by hand stays unticked while other rows change", () => {
  const untick = rememberToggle(NONE, "a", false);
  const selected = withAutoTicks(new Set(["b"]), [row("a"), row("b"), row("c")], untick);
  assert.deepEqual(ids(selected), ["b", "c"]);
});

test("editing the unticked row forgets the untick, so it ticks again when ready", () => {
  const untick = rememberToggle(NONE, "a", false);
  const forgotten = forgetUntick(untick, "a");
  assert.deepEqual(ids(forgotten), []);
  assert.deepEqual(ids(withAutoTicks(NONE, [row("a")], forgotten)), ["a"]);
});

test("ticking a row by hand forgets an earlier untick", () => {
  const untick = rememberToggle(NONE, "a", false);
  assert.deepEqual(ids(rememberToggle(untick, "a", true)), []);
});

test("a row that becomes ready later (a service chosen above, the last field filled) ticks itself then", () => {
  const before = withAutoTicks(NONE, [row("a", { state: "incomplete" })], NONE);
  assert.deepEqual(ids(before), []);
  assert.deepEqual(ids(withAutoTicks(before, [row("a")], NONE)), ["a"]);
});

test("nothing to add returns the same set, so the screen does not render again for nothing", () => {
  const selected = new Set(["a"]);
  assert.equal(withAutoTicks(selected, [row("a"), row("p", { isPast: true })], NONE), selected);
  const untick = new Set(["x"]);
  assert.equal(forgetUntick(untick, "y"), untick);
});

// D10: the table pages 20 by 20. Only the rows of the open page tick themselves; what was ticked on another page
// stays ticked, and a hand untick holds across pages.
const ALL = ["p1a", "p1b", "p2a", "p2b"].map((id) => row(id));
const atPage = (open: readonly string[]) => ALL.map((r) => ({ ...r, onPage: open.includes(r.eventId) }));
const PAGE_1 = ["p1a", "p1b"];
const PAGE_2 = ["p2a", "p2b"];

test("D10: a ready row of page 2 does not tick while page 1 is open", () => {
  assert.deepEqual(ids(withAutoTicks(NONE, atPage(PAGE_1), NONE)), ["p1a", "p1b"]);
});

test("D10: opening page 2 ticks its rows, and the rows ticked on page 1 stay ticked", () => {
  const page1 = withAutoTicks(NONE, atPage(PAGE_1), NONE);
  assert.deepEqual(ids(withAutoTicks(page1, atPage(PAGE_2), NONE)), ["p1a", "p1b", "p2a", "p2b"]);
});

test("D10: a row unticked by hand on page 1 stays unticked after going to page 2 and back", () => {
  const untick = rememberToggle(NONE, "p1a", false);
  const page1 = withAutoTicks(NONE, atPage(PAGE_1), untick);
  const page2 = withAutoTicks(page1, atPage(PAGE_2), untick);
  const back = withAutoTicks(page2, atPage(PAGE_1), untick);
  assert.deepEqual(ids(back), ["p1b", "p2a", "p2b"]);
});

test("D10: after an import or a new read the selection is empty and only the open page ticks again", () => {
  assert.deepEqual(ids(withAutoTicks(NONE, atPage(PAGE_2), NONE)), ["p2a", "p2b"]);
});

// Wiring of the screen: the rule above is the one the table uses, the icon of "ready" is a plain check, and the
// summary before saving says that visits to come enter waiting for confirmation.
const IMPORT_UI = path.join(__dirname, "..", "src", "components", "admin", "import");
const HOOK = readFileSync(path.join(IMPORT_UI, "useImportTable.ts"), "utf8");
const ROWS = readFileSync(path.join(IMPORT_UI, "ImportRows.tsx"), "utf8");
const SCREEN = readFileSync(path.join(IMPORT_UI, "ImportScreen.tsx"), "utf8");

test("the table ticks with withAutoTicks, remembers a hand untick and forgets it when the row is edited", () => {
  assert.match(HOOK, /withAutoTicks\(/);
  assert.match(HOOK, /onPage: pageIds\.has\(row\.eventId\)/);
  assert.match(HOOK, /rememberToggle\(/);
  assert.match(HOOK, /forgetUntick\(/);
});

test("'ready' shows a plain check; imported and already-there keep the check in a circle", () => {
  assert.match(ROWS, /ready: Check,/);
  assert.match(ROWS, /already: CheckCircle2,/);
  assert.match(ROWS, /imported: CheckCircle2,/);
  assert.doesNotMatch(ROWS, /\bCircle\b(?!2)/);
});

test("D10: the screen gives the table the rows of the open page; keepOnly keeps every row the filters let through", () => {
  assert.match(SCREEN, /showPage\(new Set\(pageRows\.map/);
  assert.match(SCREEN, /keepOnly\(new Set\(visible\.map/);
  assert.doesNotMatch(HOOK, /setVisibleIds/);
});

test("the summary before saving says visits to come enter waiting for confirmation", () => {
  assert.match(SCREEN, /ti\.summaryPending/);
});

// Freeze after #219 (screen froze in production): the screen hands the open page's ids on every render; storing a
// new set with the same ids rendered the screen again, forever. The table keeps the old set when the ids are equal.
test("sameIds: the same ids in any order are equal; a missing, extra or different id is not", () => {
  assert.equal(sameIds(new Set(["a", "b"]), new Set(["b", "a"])), true);
  assert.equal(sameIds(NONE, new Set()), true);
  assert.equal(sameIds(new Set(["a"]), new Set(["a", "b"])), false);
  assert.equal(sameIds(new Set(["a", "b"]), new Set(["a"])), false);
  assert.equal(sameIds(new Set(["a", "b"]), new Set(["a", "c"])), false);
});

test("the page shown to the table settles: a new set with the same ids keeps the stored one", () => {
  // The screen's effect, render after render: each render builds a new set of the same page.
  const keep = (current: ReadonlySet<string> | null, next: ReadonlySet<string>) =>
    current && sameIds(current, next) ? current : next;
  const first = keep(null, new Set(["a", "b"]));
  const second = keep(first, new Set(["a", "b"]));
  assert.equal(second, first, "same ids must keep the same object, or React renders again");
  const nextPage = keep(second, new Set(["c"]));
  assert.notEqual(nextPage, second);
  assert.deepEqual(ids(nextPage), ["c"]);
});

test("the table keeps its page when the ids did not change, and the rows list does not follow the whole table", () => {
  assert.match(HOOK, /setPageIds\(\(current\) => \(current && sameIds\(current, ids\) \? current : ids\)\)/);
  // `table` is a new object on every render: as a dependency it rebuilt every list below it on every render.
  assert.doesNotMatch(SCREEN, /\}, \[data, table\]\);/);
});
