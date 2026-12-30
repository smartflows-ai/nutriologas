// tests/chat-layout-wiring.test.ts
// Ticket #250, commit 7 (plan v1.3, rule 8 and decisions 14 to 17): the WhatsApp page leaves the admin width cap in its four
// tabs while every other admin page keeps it, and the help strip, the list and the notices use the room the screen gives.
// Source checks, as the other screen pieces: there is no browser in the test run.
// Run with: npx tsx --test tests/chat-layout-wiring.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");
const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const LAYOUT = read("src/app/admin/layout.tsx");
const PAGE = read("src/app/admin/whatsapp/page.tsx");
const HEADER = read("src/components/admin/whatsapp/WhatsAppHeader.tsx");
const LIST = read("src/components/admin/whatsapp/ChatList.tsx");
const ROW = read("src/components/admin/whatsapp/ChatRow.tsx");
const CHAT_HEAD = read("src/components/admin/whatsapp/ChatHeader.tsx");
const BANNER = read("src/components/admin/whatsapp/HelpBanner.tsx");
const COMPOSER = read("src/components/admin/whatsapp/Composer.tsx");
const BUBBLE = read("src/components/admin/whatsapp/ChatBubble.tsx");

function sourceFilesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFilesUnder(path);
    return /\.(tsx?|css)$/.test(name) ? [path] : [];
  });
}

// ---------------------------------------------------------------- the width cap
test("every admin page keeps the width cap by default: the layout's own classes are the same as before", () => {
  assert.match(LAYOUT, /max-w-6xl mx-auto px-4 pt-16 pb-8 md:px-6 md:pt-8/);
});

test("the layout leaves the cap only for a page that puts the marker, with CSS alone (no client code, no context)", () => {
  assert.match(LAYOUT, /has-\[\[data-admin-wide\]\]:max-w-none/);
  assert.match(LAYOUT, /has-\[\[data-admin-wide\]\]:h-full/);
  // the phone with an open chat uses the whole screen
  assert.match(LAYOUT, /max-md:has-\[\[data-chat-open\]\]:p-0/);
  assert.doesNotMatch(LAYOUT, /^"use client"/m, "the layout stays a server component");
  // every has-variant of the frame reads one of the known markers (data-admin-fill is the assistant screen) and nothing else
  const variants = LAYOUT.match(/[\w:-]*has-\[[^\s"`]+/g) ?? [];
  assert.ok(variants.length >= 3);
  for (const variant of variants) assert.match(variant, /has-\[\[data-(admin-wide|chat-open|admin-fill)\]\]/, variant);
});

test("only the WhatsApp page puts the marker; no other page or component of the admin does", () => {
  const holders = sourceFilesUnder("src")
    .filter((file) => /data-admin-wide/.test(readFileSync(file, "utf8")))
    .map((file) => file.replace(/\\/g, "/"));
  assert.deepEqual(holders.sort(), ["src/app/admin/layout.tsx", "src/app/admin/whatsapp/page.tsx"]);
});

test("the page puts the wide marker on its root, so the four tabs leave the cap, and fills the frame's height", () => {
  const body = PAGE.slice(PAGE.indexOf("  return (\n    // #250, rule 8"));
  const root = body.slice(body.indexOf("<div"), body.indexOf(">", body.indexOf("<div")) + 1);
  assert.match(root, /data-admin-wide/);
  assert.match(root, /supports-\[selector\(:has\(\*\)\)\]:h-full/, "fills the frame where :has() is understood");
  assert.match(root, /h-\[calc\(100vh-8\.75rem\)\]/, "keeps its old height where it is not");
  assert.match(root, /min-h-\[28rem\]/);
});

test("the open-chat marker is set only while a chat is open in the chats tab", () => {
  assert.match(PAGE, /data-chat-open=\{activeTab === "chats" && selectedChat \? "" : undefined\}/);
});

test("the four tabs share one left and right edge: none carries a frame of its own", () => {
  assert.doesNotMatch(PAGE, /FRAMED_TAB/, "no framed-tab constant");
  const afterChats = PAGE.slice(PAGE.indexOf(': activeTab === "confirmations" ?'));
  assert.doesNotMatch(code(afterChats), /max-w-\[1120px\]|max-w-(5xl|6xl|7xl)|mx-auto/, "no cap or centering on a tab");
  for (const tab of ["<PendingConfirmations />", "<MessagesTab />", "<SettingsTab"]) {
    const at = afterChats.indexOf(tab);
    assert.ok(at > 0, tab);
    assert.match(afterChats.slice(Math.max(0, at - 160), at), /<div className="w-full[^"]*">/, `${tab} fills the page`);
  }
  // Inside, nothing is centered and nothing stretches to the far edge: Configuración puts its two cards side by side from lg,
  // and a Confirmaciones row keeps its buttons right after its text.
  assert.match(read("src/components/admin/whatsapp/SettingsTab.tsx"), /mt-6 grid gap-6 lg:grid-cols-2 items-start/);
  assert.match(read("src/components/admin/PendingConfirmations.tsx"), /sm:flex-row sm:items-center sm:gap-8">\s*<div className="min-w-0 space-y-1 sm:flex-1 sm:max-w-3xl">/);
});

// ---------------------------------------------------------------- the top row
test("the title, the connected line and the tabs share one row from md up, always full width", () => {
  assert.match(HEADER, /md:flex-row md:items-center/);
  assert.doesNotMatch(code(HEADER), /max-w-(?!full)/, "the header row never has its own cap");
});

test("the title row never scrolls sideways: it compacts, then the tabs drop whole to a second row by the real width", () => {
  const h = code(HEADER);
  assert.doesNotMatch(h, /overflow-x-(auto|scroll)/, "no sideways scroll in the title row");
  assert.match(h, /md:flex-wrap/, "the row can split in two where the width asks for it");
  assert.match(h, /md:min-w-max/, "the tabs move as one block, never cut");
  assert.match(h, /sm:flex-wrap/, "inside a narrow block the tabs wrap instead of scrolling");
  // The connected line is a dot and one word; the number is in the title and read by screen readers.
  assert.match(h, /title=\{phone \? `\$\{t\.crm\.whatsapp\.connected\} \$\{phone\}` : undefined\}/);
  assert.match(h, /sr-only/);
  assert.match(h, /\{t\.crm\.whatsapp\.connectedNoNumber\}/);
  assert.doesNotMatch(h, /truncate">\{phone/);
});

test("on a phone the title and the tabs hide while a chat is open and come back on the list", () => {
  assert.match(HEADER, /hiddenOnPhone/);
  assert.match(HEADER, /hiddenOnPhone \? "max-md:hidden" : ""/);
  assert.match(PAGE, /hiddenOnPhone=\{activeTab === "chats" && !!selectedChat\}/);
});

test("the phone leaves room for the panel's menu button next to the title", () => {
  assert.match(HEADER, /max-md:pl-\[60px\]/);
});

// ---------------------------------------------------------------- the list
test("the list is 340 to 400 px wide, the search shares its row with refresh and the bell, and the filters wrap instead of hiding", () => {
  assert.match(LIST, /md:w-\[clamp\(340px,26vw,400px\)\]/);
  assert.doesNotMatch(LIST, /md:w-80/);
  const searchAt = LIST.indexOf('type="search"');
  const chipsAt = LIST.indexOf("<FilterChip");
  assert.ok(searchAt > 0 && searchAt < chipsAt, "the search row comes before the filters");
  assert.match(LIST, /aria-label=\{t\.crm\.whatsapp\.updateList\}/, "refresh is an icon button with its name");
  assert.match(LIST, /<SoundToggle sound=\{sound\} \/>/);
  // The filters stay in view and drop to a second line when the list is narrow: nothing hides past the edge, and there is room
  // between the buttons (owner, 2026-12-22).
  assert.match(LIST, /px-3 py-2\.5 border-b border-gray-100 dark:border-gray-800 flex flex-wrap gap-2/);
  assert.doesNotMatch(LIST, /flex-nowrap|overflow-x-auto/);
});

test("each row shows the phone, on the same line as the help reason or the bot badge, and not twice when the name is the number", () => {
  assert.match(ROW, /const showPhone = !!chat\.pushName/);
  assert.match(ROW, /tabular-nums/);
  assert.match(ROW, /showPhone &&/);
});

// ---------------------------------------------------------------- the open chat
test("the chat header leaves room for the panel's menu button on a phone and keeps the back arrow", () => {
  assert.match(CHAT_HEAD, /max-md:pl-16/);
  assert.match(CHAT_HEAD, /aria-label=\{t\.crm\.whatsapp\.backToChats\}/);
  assert.match(CHAT_HEAD, /md:hidden/);
});

test("the help strip is one row: reason that cuts with an ellipsis, buttons that never shrink, full text in the title", () => {
  const visible = code(BANNER);
  assert.doesNotMatch(visible, /\{help\.needsHelp\}:\s*\{reasonText/, 'no "Necesita ayuda:" shown in the strip');
  assert.match(visible, /title=\{fullText\}/);
  assert.match(visible, /const fullText = `\$\{help\.needsHelp\}: /);
  assert.match(visible, /truncate/);
  assert.match(visible, /shrink-0/);
  assert.match(visible, /aria-label=\{help\.take\}/);
  assert.match(visible, /aria-label=\{help\.resolve\}/);
  // the labels show from sm up; on a phone the buttons are icons of 44 px
  assert.match(visible, /min-h-11 min-w-11/);
  assert.match(visible, /hidden sm:inline/);
});

test("on a phone the strip shows priority and wait with words, not only in the title", () => {
  const b = code(BANNER);
  assert.match(b, /const phoneMeta = /);
  assert.match(b, /sm:hidden[^"]*">\{phoneMeta\}/, "a short second line below sm");
  assert.match(b, /priorityLabel/);
  assert.match(b, /waited \? `\$\{help\.waiting\} \$\{waited\}`/);
});

test("the two bot notices above the box are one line", () => {
  assert.match(COMPOSER, /whatsapp\.composerHint/);
  const notice = COMPOSER.slice(COMPOSER.indexOf("{notice"), COMPOSER.indexOf("<form"));
  assert.match(notice, /truncate/);
  assert.doesNotMatch(COMPOSER, /<p className="hidden sm:block text-\[11px\]/, "the separate hint paragraph is gone");
});

test("bubbles keep a reading width on very wide screens", () => {
  assert.match(BUBBLE, /md:max-w-\[min\(75%,40rem\)\]/);
});

test("nothing new uses a fixed color, a shadow or an emoji in these pieces", () => {
  for (const [name, source] of Object.entries({ HEADER, LIST, ROW, CHAT_HEAD, BANNER, COMPOSER })) {
    assert.doesNotMatch(code(source), /#[0-9a-fA-F]{3,8}\b/, name);
    assert.doesNotMatch(code(source), /\bshadow(?:-\w+)?\b/, name);
    assert.doesNotMatch(code(source), /\b(?:bg|text|border|ring)-(?:green|emerald|blue|indigo|purple|pink|teal|cyan|sky|violet|rose|orange|yellow|lime)-\d{2,3}\b/, name);
  }
});
