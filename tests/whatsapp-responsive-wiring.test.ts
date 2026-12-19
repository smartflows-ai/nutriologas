// tests/whatsapp-responsive-wiring.test.ts
// The WhatsApp screen on phones (owner, 2026-12-19, /impeccable): the header no longer squeezes the title and four
// tabs into one line, the height leaves out a phone browser's bars so the composer stays visible, and dark mode has no
// light borders or light avatar circles. Source checks: the layout is markup, there is no browser in the test run.
// Run with: npx tsx --test tests/whatsapp-responsive-wiring.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const PAGE = readFileSync("src/app/admin/whatsapp/page.tsx", "utf8");

test("height: the dynamic viewport (100dvh) where supported, so the composer is not hidden under the phone's bars", () => {
  // 100vh first for browsers without dvh (iOS before 15.4), then dvh wherever it is supported, at both sizes.
  assert.match(PAGE, /h-\[calc\(100vh-9\.5rem\)\] supports-\[height:100dvh\]:h-\[calc\(100dvh-9\.5rem\)\]/);
  assert.match(PAGE, /md:h-\[calc\(100vh-8\.75rem\)\] md:supports-\[height:100dvh\]:h-\[calc\(100dvh-8\.75rem\)\]/);
});

test("header: stacked on phones, one row from lg; tabs scroll sideways and show only their icon below sm", () => {
  assert.match(PAGE, /flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between/);
  assert.match(PAGE, /overflow-x-auto scrollbar-slim/);
  assert.match(PAGE, /aria-label=\{label\}[\s\S]{0,900}<span className="hidden sm:inline">\{label\}<\/span>/);
});

test("open chat on phones: a labelled back button, the bot state only as the switch's title, 44px targets", () => {
  assert.match(PAGE, /aria-label=\{t\.crm\.whatsapp\.backToChats\}/);
  assert.match(PAGE, /<span className="hidden sm:inline text-xs[^"]*">\{botOn \?/);
  assert.match(PAGE, /min-h-11 min-w-11 sm:min-h-0 sm:min-w-0 p-2\.5 flex items-center justify-center rounded-lg bg-primary/);
});

test("dark mode: every gray border and the avatar circle have a dark variant", () => {
  const lightOnly = PAGE.split("\n").filter(
    (line) => /border-gray-(50|100|200)\b/.test(line) && !/dark:border-gray-/.test(line),
  );
  assert.deepEqual(lightOnly, []);
  assert.match(PAGE, /w-12 h-12 bg-gray-100 dark:bg-gray-800 rounded-full/);
  // The list row no longer paints a dark background outside hover.
  assert.doesNotMatch(PAGE, /hover:bg-gray-50 dark:bg-gray-950/);
});

test("a list hidden on a wide screen still shows on a phone when no chat is open (no blank screen)", () => {
  assert.match(PAGE, /chatListCollapsed \? \(selectedChat \? 'hidden' : 'flex md:hidden'\)/);
});

test("tabs: the scrollbar sits at the frame's edge; the content is centred inside it", () => {
  assert.doesNotMatch(PAGE, /overflow-y-auto scrollbar-slim p-4 md:p-8 max-w-/);
  assert.match(PAGE, /<div className="p-3 sm:p-4 md:p-8 max-w-6xl mx-auto w-full lg:h-full">\s*<MessagesTab \/>/);
});

test("custom messages: two columns on wide screens (settings left, messages right), one column on phones", () => {
  const TAB = readFileSync("src/components/admin/whatsapp/messages/MessagesTab.tsx", "utf8");
  assert.match(TAB, /grid gap-4 sm:gap-6 lg:grid-cols-\[minmax\(0,22rem\)_minmax\(0,1fr\)\]/);
  assert.match(TAB, /<aside className="[^"]*">[\s\S]*<ReminderTimingBlock[\s\S]*<\/aside>/);
  assert.doesNotMatch(TAB, /max-w-3xl/);
});

test("custom messages on wide screens: each column scrolls on its own; on phones the timing block starts closed", () => {
  const TAB = readFileSync("src/components/admin/whatsapp/messages/MessagesTab.tsx", "utf8");
  assert.match(PAGE, /overflow-y-auto scrollbar-slim lg:overflow-hidden/);
  assert.equal((TAB.match(/lg:max-h-full lg:overflow-y-auto scrollbar-slim/g) ?? []).length, 2);
  const TIMING = readFileSync("src/components/admin/whatsapp/messages/ReminderTimingBlock.tsx", "utf8");
  assert.match(TIMING, /window\.matchMedia\(PHONE_QUERY\)\.matches\) detailsRef\.current\.open = false;/);
  assert.match(TIMING, /group-open:rotate-180/);
});

