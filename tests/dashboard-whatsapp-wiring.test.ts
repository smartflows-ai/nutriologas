// Guard: the dashboard's message counts leave out group chats and broadcast lists (the sync stores them too).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("the dashboard's WhatsApp message query excludes group chats and broadcast lists", () => {
  const source = readFileSync("src/lib/dashboard/data.ts", "utf8");
  assert.match(source, /remoteJid: \{ endsWith: "@g\.us" \}/);
  assert.match(source, /remoteJid: \{ endsWith: "@broadcast" \}/);
});
