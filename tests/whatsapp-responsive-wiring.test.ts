// tests/whatsapp-responsive-wiring.test.ts
// The WhatsApp screen on phones (owner, 2026-12-19, /impeccable): the header no longer squeezes the title and four
// tabs into one line, the height leaves out a phone browser's bars so the composer stays visible, and dark mode has no
// light borders or light avatar circles. Source checks: the layout is markup, there is no browser in the test run.
// Run with: npx tsx --test tests/whatsapp-responsive-wiring.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const PAGE = readFileSync("src/app/admin/whatsapp/page.tsx", "utf8");
// The screen is split in pieces (ticket #250). Each check reads the piece that owns that markup; the checks that
// cover the whole screen read all of them.
const piece = (name: string) => readFileSync(`src/components/admin/whatsapp/${name}.tsx`, "utf8");
const HEADER = piece("WhatsAppHeader");
const LIST = piece("ChatList");
const ROW = piece("ChatRow");
const CHAT_HEAD = piece("ChatHeader");
const COMPOSER = piece("Composer");
const SETTINGS = piece("SettingsTab");
const SCREEN = [PAGE, HEADER, LIST, ROW, CHAT_HEAD, COMPOSER, SETTINGS, piece("ChatBubble"), piece("MessageList"), piece("OptOutBand"), piece("ChatDialogs")].join("\n");

test("height: the page fills its frame; on a phone the dynamic viewport (100dvh) caps it, so the composer is not hidden under the bars", () => {
  // #250 rule 8: the frame gives the height (h-full). On a phone, 100vh first for browsers without dvh (iOS before 15.4), then
  // dvh wherever it is supported; with a chat open there is no padding around the page, on the list there are 0.5 rem each side.
  assert.match(PAGE, /supports-\[selector\(:has\(\*\)\)\]:h-full min-h-\[28rem\] flex flex-col \$\{/);
  assert.match(PAGE, /PHONE_CHAT_CAP = "max-md:max-h-\[100vh\] max-md:supports-\[height:100dvh\]:max-h-\[100dvh\]"/);
  assert.match(PAGE, /PHONE_LIST_CAP = "max-md:max-h-\[calc\(100vh-1rem\)\] max-md:supports-\[height:100dvh\]:max-h-\[calc\(100dvh-1rem\)\]"/);
});

test("page pattern: the title sits on the page like the other admin screens; tabs on their own row; only chats framed", () => {
  // The same h1 pattern as the other admin screens, smaller so the title, the connected line and the tabs fit one row from md up
  // (#250 rule 8, owner 2026-12-22): a 22 px primary icon, the connected line beside it.
  assert.match(HEADER, /<h1 className="text-lg md:text-xl font-semibold text-gray-900 dark:text-white flex items-center gap-2\.5">\s*<MessageSquare className="text-primary shrink-0" size=\{22\}/);
  assert.match(HEADER, /<p\s+className="text-gray-500 dark:text-gray-400 text-xs md:text-sm flex items-center gap-1\.5 min-w-0"/);
  assert.match(PAGE, /activeTab === "chats" \? \(\s*<div className="flex-1 min-h-0 flex overflow-hidden \[scrollbar-gutter:stable\]">\s*<div className=\{`flex-1 min-w-0 flex overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 max-md:rounded-none max-md:border-x-0 /);
});

test("tabs on phones: four across the width, each icon with its short name below (no hover on a phone)", () => {
  assert.match(HEADER, /min-w-0 md:min-w-max md:max-w-full md:flex-1 grid grid-cols-4 gap-1 sm:flex sm:flex-wrap sm:items-center/);
  // The visible name is the accessible name (label in name): short on phones, full from sm; no aria-label over it.
  assert.match(HEADER, /<span className="sm:hidden text-\[11px\] leading-tight[^"]*">\{short\}<\/span>\s*<span className="hidden sm:inline">\{label\}<\/span>/);
  assert.doesNotMatch(HEADER, /aria-label=\{label\}/);
  for (const key of ["tabChatsShort", "tabConfirmationsShort", "tabMessagesShort", "tabSettingsShort"]) {
    assert.match(HEADER, new RegExp(`short: t\\.crm\\.whatsapp\\.${key}`));
  }
});

test("open chat on phones: a labelled back button, the bot state only as the switch's title, 44px targets", () => {
  assert.match(CHAT_HEAD, /aria-label=\{t\.crm\.whatsapp\.backToChats\}/);
  assert.match(CHAT_HEAD, /<span className="hidden sm:inline text-xs[^"]*">\{botOn \?/);
  assert.match(COMPOSER, /min-h-11 min-w-11 sm:min-h-0 sm:min-w-0 p-2\.5 flex items-center justify-center rounded-xl bg-primary/);
});

test("dark mode: every gray border and the avatar circle have a dark variant", () => {
  const lightOnly = SCREEN.split("\n").filter(
    (line) => /border-gray-(50|100|200)\b/.test(line) && !/dark:border-gray-/.test(line),
  );
  assert.deepEqual(lightOnly, []);
  assert.match(ROW, /w-12 h-12 bg-gray-200 dark:bg-gray-800 rounded-full/);
  // The list row no longer paints a dark background outside hover.
  assert.doesNotMatch(SCREEN, /hover:bg-gray-50 dark:bg-gray-950/);
});

test("a list hidden on a wide screen still shows on a phone when no chat is open (no blank screen)", () => {
  assert.match(LIST, /chatListCollapsed \? \(selectedChat \? 'hidden' : 'flex md:hidden'\)/);
});

test("other tabs: on the page, aligned with the title (no centred narrow column), scrolling to the edge", () => {
  // #250: the frame inside is today's width (1104 px of content), centered; the title row above spans the full width.
  assert.doesNotMatch(PAGE, /max-w-(5xl|6xl) mx-auto/);
  assert.match(PAGE, /<div className=\{`\$\{FRAMED_TAB\} lg:h-full`\}>\s*<MessagesTab \/>/);
});

test("custom messages: two columns on wide screens (settings left, messages right), one column on phones", () => {
  const TAB = readFileSync("src/components/admin/whatsapp/messages/MessagesTab.tsx", "utf8");
  assert.match(TAB, /grid gap-4 sm:gap-6 lg:grid-cols-\[minmax\(0,22rem\)_minmax\(0,1fr\)\]/);
  assert.match(TAB, /<aside className="[^"]*">[\s\S]*<ReminderTimingBlock[\s\S]*<\/aside>/);
  assert.doesNotMatch(TAB, /max-w-3xl/);
});

test("custom messages on wide screens: each column scrolls on its own; on phones the timing block starts closed", () => {
  const TAB = readFileSync("src/components/admin/whatsapp/messages/MessagesTab.tsx", "utf8");
  assert.match(PAGE, /overflow-y-auto scrollbar-slim \[scrollbar-gutter:stable\] lg:overflow-hidden/);
  assert.equal((TAB.match(/lg:max-h-full lg:overflow-y-auto scrollbar-slim/g) ?? []).length, 2);
  const TIMING = readFileSync("src/components/admin/whatsapp/messages/ReminderTimingBlock.tsx", "utf8");
  assert.match(TIMING, /window\.matchMedia\(PHONE_QUERY\)\.matches\) detailsRef\.current\.open = false;/);
  assert.match(TIMING, /group-open:rotate-180/);
});

test("the four tabs look alike: one card style, one heading size, one right edge", () => {
  // Same box for every tab: a stable scrollbar gutter, so the right edge never moves between tabs.
  assert.equal((PAGE.match(/\[scrollbar-gutter:stable\]/g) ?? []).length, 4);
  // The card of the chats frame and WhatsAppRiskCard, also in Configuración IA and Mensajes personalizados.
  const CARD = /bg-white dark:bg-gray-900 [^"]*rounded-xl border border-gray-200 dark:border-gray-800/;
  assert.match(SETTINGS, new RegExp(`onSubmit=\\{handleSaveConfig\\} className="${CARD.source}`));
  const TAB = readFileSync("src/components/admin/whatsapp/messages/MessagesTab.tsx", "utf8");
  assert.equal((TAB.match(/bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800/g) ?? []).length, 2);
  assert.doesNotMatch(SCREEN + TAB, /dark:bg-gray-950 rounded-xl border border-gray-100/);
  // Section headings in Configuración IA match the rest: text-base, no text-xl (the notice popup keeps its own).
  const form = SETTINGS.slice(SETTINGS.indexOf("onSubmit={handleSaveConfig}"), SETTINGS.indexOf("</form>"));
  assert.doesNotMatch(form, /text-xl/);
});

