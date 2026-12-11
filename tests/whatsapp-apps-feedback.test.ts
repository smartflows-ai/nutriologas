// tests/whatsapp-apps-feedback.test.ts
// WhatsApp and Apps part of plan .claude/plans/confirmaciones-ui.plan.md (group B).
// Only what is hard to redo asks first: disconnecting an app (the QR or the authorization again) and deleting a
// chat. No window blocks the screen just to say "done", and no server text reaches the screen raw.
// Reads the source (no database, no WhatsApp). Run with: npx tsx --test tests/whatsapp-apps-feedback.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { es } from "../src/i18n/es";
import { en } from "../src/i18n/en";

const ROOT = path.join(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

const CHATS = read("src/app/admin/whatsapp/page.tsx");
const APPS = read("src/app/admin/apps/page.tsx");
const CONNECT = read("src/app/admin/apps/WhatsAppConnectModal.tsx");
const HELP = read("src/components/admin/whatsapp/HelpSettingsCard.tsx");
const RISK = read("src/components/admin/WhatsAppRiskCard.tsx");

test("no window that only says done: the WhatsApp and Apps screens report through notify", () => {
  for (const code of [CHATS, APPS]) {
    assert.doesNotMatch(code, /notificationState/);
    assert.doesNotMatch(code, /integrationsUi\.understood/);
    assert.doesNotMatch(code, /@\/hooks\/useToast/);
    assert.match(code, /from ["']@\/components\/ui\/feedback\/notify["']/);
  }
});

test("deleting a chat asks in the danger tone, names it, and never shows the whole phone", () => {
  assert.match(CHATS, /useConfirm\(\)/);
  assert.match(CHATS, /deleteNamedTitle/);
  assert.match(CHATS, /maskPhone\(/);
  assert.match(CHATS, /deleteChatAction/);
  assert.doesNotMatch(CHATS, /remoteJid\?\.split\(['"]@['"]\)\[0\]\}/);
  const del = CHATS.slice(CHATS.indexOf("const requestDeleteChat"));
  assert.match(del.slice(0, 1500), /tone: "danger"/);
});

test("the bot settings show their result beside the save button", () => {
  assert.match(CHATS, /<InlineStatus\b/);
  assert.match(CHATS, /disabled=\{saveConfig\.busy\}/);
});

test("disconnecting an app asks in the danger tone, names the app by its commercial name, and stays busy", () => {
  assert.doesNotMatch(APPS, /ConfirmModal/);
  const dialog = APPS.slice(APPS.indexOf("<ConfirmDialog"));
  const props = dialog.slice(0, 900);
  assert.match(props, /disconnectNamedTitle/);
  assert.match(props, /getProviderName\(disconnectAsk\)/);
  assert.match(props, /tone="danger"/);
  assert.match(props, /busy=\{disconnecting === disconnectAsk\}/);
  assert.match(props, /error=\{disconnectError\}/, "a failed disconnect says why inside the dialog");
  assert.match(props, /<ProgressLabel active steps=\{disconnectSteps\} \/>/, "the WhatsApp steps show inside the busy dialog");
  // The action button says verb + thing, never "Sí, desconectar".
  assert.doesNotMatch(APPS, /confirmDisconnect/);
});

test("an unknown sign-in error code from the URL is never shown as it came", () => {
  assert.doesNotMatch(APPS, /let msg = err;/);
});

test("the connect window is the shared Dialog and shows translated errors inside it", () => {
  assert.match(CONNECT, /<Dialog\b/);
  assert.doesNotMatch(CONNECT, /data\.error/);
  assert.doesNotMatch(CONNECT, /@\/hooks\/useToast/);
  assert.match(CONNECT, /role="alert"/);
});

test("a click outside or Escape does not close the QR window while the phone scans it", () => {
  assert.match(CONNECT, /<Dialog\b[^>]*dismissible=\{step !== "qr"\}/);
});

test("the help and sending cards save once and show the result beside their control", () => {
  for (const code of [HELP, RISK]) {
    assert.match(code, /from ["']@\/components\/ui\/feedback\/useAction["']/);
    assert.match(code, /<InlineStatus\b/);
    assert.doesNotMatch(code, /setSaved\(|setSendsMessage|setMessage\(/);
  }
});

test("the new texts exist in both languages", () => {
  for (const dict of [es, en]) {
    assert.ok(dict.crm.whatsapp.deleteChatAction.trim());
    assert.match(dict.integrationsUi.disconnectNamedTitle, /\{provider\}/);
    assert.ok(dict.integrationsUi.disconnectConsequence.trim());
  }
});
