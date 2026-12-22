// tests/chat-react-ui.test.ts
// Ticket #250, commit 5b (rule 7): the button, the row of six and the page wiring. Source checks, as the other screen
// pieces: there is no browser in the test run.
// Run with: npx tsx --test tests/chat-react-ui.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");
const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const PICKER = read("src/components/admin/whatsapp/ReactionPicker.tsx");
const BUBBLE = read("src/components/admin/whatsapp/ChatBubble.tsx");
const LIST = read("src/components/admin/whatsapp/MessageList.tsx");
const PAGE = read("src/app/admin/whatsapp/page.tsx");

test("the row has the six reactions of the rules, each a button with its own name from i18n", () => {
  assert.match(PICKER, /REACTION_EMOJIS/);
  assert.match(PICKER, /aria-label=\{name\}/);
  for (const key of ["reactNameThumbsUp", "reactNameHeart", "reactNameLaugh", "reactNameSurprised", "reactNameSad", "reactNameThanks"]) {
    assert.match(PICKER, new RegExp(`t\\.crm\\.whatsapp\\.${key}`), key);
  }
  assert.match(PICKER, /aria-pressed=\{emoji === current\}/, "the reaction already put is marked");
  assert.match(PICKER, /onPick\(emoji === current \? "" : emoji\)/, "tapping your own reaction removes it; another one replaces it");
});

test("the row and its button are keyboard and touch friendly: Escape closes, 44 px targets, the group has a name", () => {
  assert.match(PICKER, /event\.key === "Escape"/);
  assert.match(PICKER, /min-h-11 min-w-11/);
  assert.match(PICKER, /role="group"/);
  assert.match(PICKER, /aria-label=\{t\.crm\.whatsapp\.reactToMessage\}/);
  assert.match(PICKER, /aria-haspopup="true"/);
  assert.match(PICKER, /aria-expanded=\{open\}/);
});

test("the row opens downward when there is no room above, and stays inside the scrolling area", () => {
  assert.match(PICKER, /below \? "top-full[^"]*" : "bottom-full[^"]*"/);
  assert.match(BUBBLE, /closest\("\[data-message-scroll\]"\)/);
  assert.match(LIST, /data-message-scroll/);
});

test("the emoji of the row is the only emoji of the screen's buttons; nothing else is fixed color or shadow", () => {
  assert.doesNotMatch(code(PICKER), /#[0-9a-fA-F]{3,8}\b|\bshadow\b/);
  assert.doesNotMatch(code(PICKER), /\b(?:bg|text|border|ring)-(?:green|emerald|blue|indigo|purple|pink|teal|cyan|sky|violet|rose|orange|yellow|lime)-\d{2,3}\b/);
  assert.match(PICKER, /dark:/, "dark mode has its own colors");
});

test("the bubble shows the reaction button on hover and on keyboard focus, hides it on touch screens, and opens on a long press", () => {
  assert.match(PICKER, /group-hover:opacity-100/);
  assert.match(PICKER, /focus-visible:opacity-100/);
  assert.match(PICKER, /\[@media\(hover:none\)\]:hidden/);
  assert.match(BUBBLE, /className=\{`group relative/, "the bubble is the hover group of its button");
  assert.match(BUBBLE, /onTouchStart=/);
  assert.match(BUBBLE, /onTouchEnd=/);
  assert.match(BUBBLE, /onTouchMove=/);
  assert.match(BUBBLE, /LONG_PRESS_MS/);
  assert.match(BUBBLE, /canReact &&/, "nothing is offered on a message that cannot be reacted to");
});

test("the page sends the reaction to the react route, reloads the chat, and shows no pill before the server says yes", () => {
  assert.match(PAGE, /`\/api\/apps\/whatsapp\/chats\/\$\{selectedChat\.id\}\/react`/);
  assert.match(PAGE, /JSON\.stringify\(\{ messageId: msg\.id, emoji \}\)/);
  const handler = PAGE.slice(PAGE.indexOf("const reactToMessageOnScreen"), PAGE.indexOf("const requestDeleteChat"));
  assert.match(handler, /fetchMessages\(selectedChat\.id\)/);
  assert.match(handler, /translateApiError\(t,/);
  assert.match(handler, /type: "error"/);
  assert.doesNotMatch(handler, /setMessages|setUnsentMessages/, "the pill comes from the server list, never from a guess");
  assert.match(PAGE, /reactableKeyOf\(msg\)/);
  assert.match(PAGE, /isReactableChatJid\(selectedChat\.remoteJid\)/);
  assert.match(PAGE, /!msg\.sendState/);
});

test("the list passes the reaction props down to every bubble", () => {
  for (const prop of ["canReact", "onReact", "reactBusy"]) assert.match(LIST, new RegExp(prop), prop);
});

test("the texts exist in the types and in both dictionaries", () => {
  const types = read("src/i18n/types.ts");
  const es = read("src/i18n/es.ts");
  const en = read("src/i18n/en.ts");
  for (const key of ["reactToMessage", "reactNameThumbsUp", "reactNameHeart", "reactNameLaugh", "reactNameSurprised", "reactNameSad", "reactNameThanks"]) {
    assert.match(types, new RegExp(`${key}: string`), `${key} in types`);
    assert.match(es, new RegExp(`${key}: "`), `${key} in es`);
    assert.match(en, new RegExp(`${key}: "`), `${key} in en`);
  }
});
