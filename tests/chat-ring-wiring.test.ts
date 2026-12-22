// tests/chat-ring-wiring.test.ts
// The new-message sound reaches the WhatsApp panel (plan importadas-mover-google §D). Browser code, so this test reads
// the source like the other wiring tests. Rules: chat-ring.test.ts.
// Run with: npx tsx --test tests/chat-ring-wiring.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const read = (file: string) => readFileSync(path.join(__dirname, "..", file), "utf8");
const PAGE = read("src/app/admin/whatsapp/page.tsx");
const LISTPANE = read("src/components/admin/whatsapp/ChatList.tsx");
const HOOK = read("src/components/admin/whatsapp/useNewMessageSound.ts");
const BELL = read("src/components/admin/whatsapp/SoundToggle.tsx");

test("panel: every chats answer from the server goes through the sound check", () => {
  const calls = PAGE.match(/sound\.onChats\(/g) ?? [];
  // The first load, the 5-second poll and the refresh after a help action.
  assert.equal(calls.length, 3);
  assert.match(LISTPANE, /<SoundToggle sound=\{sound\} \/>/);
  assert.match(PAGE, /sound=\{sound\}/);
});

test("sound: woken by the first click or key, played only when running, errors never break the poll", () => {
  assert.match(HOOK, /addEventListener\("pointerdown", wake/);
  assert.match(HOOK, /addEventListener\("keydown", wake/);
  assert.match(HOOK, /ctx\.state !== "running"\) return;/);
  assert.match(HOOK, /shouldRing\(previous\.current, current\)/);
  assert.match(HOOK, /ringAllowed\(\{ muted/);
  assert.match(HOOK, /catch \{/);
  // One player per visit, closed on leaving (Safari caps them); a player put to sleep later shows "waiting" again.
  assert.match(HOOK, /void context\.current\?\.close\(\)\.catch\(\(\) => undefined\);\s*context\.current = null;/);
  assert.match(HOOK, /created\.onstatechange = \(\) => setWaiting\(created\.state !== "running"\);/);
});

test("bell: lucide icons, text from i18n, theme tokens", () => {
  assert.match(BELL, /import \{ Bell, BellOff \} from "lucide-react"/);
  assert.match(BELL, /aria-label=\{label\}/);
  assert.match(BELL, /t\.crm\.whatsapp\.sound;/);
  assert.doesNotMatch(BELL, /#[0-9a-fA-F]{3,6}\b|(red|green|blue|amber|purple)-[0-9]{3}/);
});
