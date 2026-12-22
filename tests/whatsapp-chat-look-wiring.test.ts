// tests/whatsapp-chat-look-wiring.test.ts
// The look of the chats screen (ticket #250, commit 2, approved sketch): a flat screen that wears each business's own
// color. Source checks: the look is markup, there is no browser in the test run.
// Run with: npx tsx --test tests/whatsapp-chat-look-wiring.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (name: string) => readFileSync(join(process.cwd(), "src/components/admin/whatsapp", name), "utf8").replace(/\r\n/g, "\n");

const BUBBLE = read("ChatBubble.tsx");
const MARKERS = read("ChatMarkers.tsx");
const ROW = read("ChatRow.tsx");
const LIST = read("ChatList.tsx");
const CHAT_HEAD = read("ChatHeader.tsx");
const COMPOSER = read("Composer.tsx");
const TABS = read("WhatsAppHeader.tsx");
const MESSAGES = read("MessageList.tsx");
const LOOK = read("look.ts");
const PIECES = { BUBBLE, MARKERS, ROW, LIST, CHAT_HEAD, COMPOSER, TABS, MESSAGES };

test("rule 1: a sent bubble is a light tint of the business color with dark text, a received one is neutral", () => {
  // Tinted with the theme variable, never a solid primary fill and never a fixed color.
  assert.match(BUBBLE, /msg\.fromMe \? '[^']*\bbg-primary\/25 dark:bg-primary\/40\b[^']*'/);
  assert.doesNotMatch(BUBBLE, /bg-primary text-\[color:var\(--on-primary\)\]/);
  assert.match(BUBBLE, /msg\.fromMe \? '[^']*\btext-gray-900 dark:text-gray-50\b/);
  // Received: white on light, gray on dark, with a gray edge that has its dark variant.
  assert.match(BUBBLE, /bg-white dark:bg-gray-800 [^']*border-gray-200 dark:border-gray-700/);
});

test("rule 1: a very dark tenant color keeps its sent bubble visible in dark mode through a neutral edge", () => {
  assert.match(BUBBLE, /border-black\/10 dark:border-white\/20/);
});

test("flat: no shadow on the bubbles, the day label, the list, the header or the composer", () => {
  for (const [name, source] of Object.entries(PIECES)) {
    assert.doesNotMatch(source, /\bshadow(-[a-z0-9]+)?\b/, `${name} has a shadow`);
  }
});

test("no fixed colors in the new look: no hex value and no brand palette class", () => {
  const brand = /\b(?:bg|text|border|ring|from|to|via|fill|stroke)-(?:green|emerald|blue|indigo|purple|pink|teal|cyan|sky|violet|fuchsia|rose|orange|yellow|lime)-\d{2,3}\b/;
  // Comments carry ticket numbers such as #182, which look like hex values: look at the code only.
  const code = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  for (const [name, source] of Object.entries(PIECES)) {
    assert.doesNotMatch(code(source), /#[0-9a-fA-F]{3,8}\b/, `${name} has a hex value`);
    assert.doesNotMatch(code(source), brand, `${name} has a palette color`);
  }
});

test("no delivered or read marks (owner, 2026-12-22): a bubble keeps only Enviando and No se envió", () => {
  assert.doesNotMatch(BUBBLE + ROW, /\bCheckCheck\b|\bCheck\b/);
  assert.match(BUBBLE, /t\.crm\.whatsapp\.sendingMessage/);
  assert.match(BUBBLE, /t\.crm\.whatsapp\.sendFailed/);
});

test("a failed bubble has a dashed edge and keeps its role=alert", () => {
  assert.match(BUBBLE, /msg\.sendState === "failed" \? 'border-dashed'/);
  assert.match(BUBBLE, /role=\{msg\.sendState === "failed" \? "alert" : undefined\}/);
});

test("the corner of the sender is tighter, like a chat tail", () => {
  assert.match(BUBBLE, /rounded-tr-sm/);
  assert.match(BUBBLE, /rounded-tl-sm/);
});

test("list row: the unread count sits on the preview line, so the help reason keeps the full width", () => {
  assert.match(ROW, /parseWhatsAppToMarkdown\(chat\.lastMessage \|\| ""\)\}\s*<\/ReactMarkdown>\s*<\/div>\s*<UnreadBadge count=\{chat\.unreadCount \?\? 0\} \/>\s*<\/div>/);
});

test("list row: the time of a chat with unread messages is ink, not the business color", () => {
  assert.doesNotMatch(ROW, /text-primary font-semibold/);
  assert.match(ROW, /chat\.unreadCount > 0 \? "text-gray-900 dark:text-white font-semibold"/);
});

test("list row: the avatar circle is gray with a dark variant, and its badges carry the dark-mode edge", () => {
  assert.match(ROW, /w-12 h-12 bg-gray-200 dark:bg-gray-800 rounded-full/);
  assert.match(ROW, /\$\{PRIMARY_EDGE\}/);
});

test("the edge for a primary fill is one shared rule, drawn from the text color so any tenant color keeps it visible", () => {
  assert.match(LOOK, /export const PRIMARY_EDGE =/);
  assert.match(LOOK, /dark:border-\[color:color-mix\(in_srgb,rgb\(var\(--color-primary-rgb\)\)_60%,white\)\]/);
  for (const [name, source] of Object.entries({ MARKERS, COMPOSER, ROW })) {
    assert.match(source, /PRIMARY_EDGE/, `${name} uses the edge`);
  }
});

test("day label and unread line: ink on a neutral label, no business color as text", () => {
  const day = MARKERS.slice(MARKERS.indexOf("export function DaySeparator"), MARKERS.indexOf("export function UnreadDivider"));
  assert.doesNotMatch(day, /shadow/);
  const divider = MARKERS.slice(MARKERS.indexOf("export function UnreadDivider"), MARKERS.indexOf("export function UnreadBadge"));
  assert.doesNotMatch(divider, /text-primary/);
  assert.match(divider, /text-gray-900 dark:text-white/);
});

test("tabs: the icon wears the business color and the name stays ink, so a very light color is still readable", () => {
  assert.doesNotMatch(TABS, /border-gray-200 dark:border-gray-800 text-primary/);
  assert.match(TABS, /activeTab === id \? 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-gray-900 dark:text-white'/);
  assert.match(TABS, /activeTab === id \? "text-primary" : ""/);
});

test("composer: rounded field and send button, the send button with the dark-mode edge", () => {
  assert.match(COMPOSER, /rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900/);
  assert.match(COMPOSER, /rounded-xl bg-primary text-\[color:var\(--on-primary\)\][^"]*\$\{PRIMARY_EDGE\}/);
});

test("messages: bubbles sit closer together than before", () => {
  assert.match(MESSAGES, /space-y-1\.5 md:space-y-2/);
  assert.doesNotMatch(MESSAGES, /space-y-3 md:space-y-4/);
});

test("header: the avatar is neutral and the switch keeps an edge when it is on in dark mode", () => {
  assert.match(CHAT_HEAD, /bg-gray-200 dark:bg-gray-800 rounded-full items-center justify-center text-gray-700 dark:text-gray-200/);
  assert.match(CHAT_HEAD, /botOn \? `bg-primary \$\{PRIMARY_EDGE\}`/);
});

test("the time on a sent bubble stays readable on a very dark business color (4.5:1 needs gray-700 or darker)", () => {
  assert.match(BUBBLE, /msg\.fromMe \? 'text-gray-700 dark:text-gray-200' : 'text-gray-500 dark:text-gray-400'/);
});
