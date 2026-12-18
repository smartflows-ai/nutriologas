// Keeping a business's WhatsApp setup when its line is disconnected (plan whatsapp-reconectar-conservar, part B).
// "Desconectar" deletes the instance in the connection but keeps the connected_apps row: the bot's prompt
// (waContext), its temperature, the switch and the risk state stay; only the line's own data is cleared.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  PREVIOUS_PHONE_META,
  carryPreviousPhone,
  clearedLinePatch,
  isLineDisconnected,
  phoneLearnedPatch,
} from "../src/lib/whatsapp-line-keep";
import { DISCONNECTED } from "../src/lib/whatsapp-disconnect-state";

const NOW = new Date("2026-12-18T06:00:00Z");
const src = (path: string) => readFileSync(path, "utf8");

// ── clearedLinePatch ────────────────────────────────────────────────────────

test("clearing a line removes the connection's own data and marks it disconnected", () => {
  const patch = clearedLinePatch({ waPhoneNumber: "5215550001111" }, NOW);
  assert.equal(patch.waStatus, DISCONNECTED);
  assert.equal(patch.waInstanceName, null);
  assert.equal(patch.waInstanceId, null);
  assert.equal(patch.waQrCode, null);
  assert.equal(patch.waPhoneNumber, null);
  assert.equal(patch.waWebhookUrl, null);
  assert.equal(patch.accessToken, "");
  assert.equal(patch.consecutiveFailures, 0);
  assert.deepEqual(patch.lastDisconnectedAt, NOW);
});

test("clearing a line never touches the prompt, the temperature, the switch or the risk state", () => {
  const keys = Object.keys(clearedLinePatch({ waPhoneNumber: "5215550001111" }, NOW));
  for (const kept of ["waContext", "waTemperature", "killSwitch", "riskState", "statusReason", "sendingPausedAt"]) {
    assert.equal(keys.includes(kept), false, `${kept} must stay as it is`);
  }
});

test("the number of the line is kept apart, only to compare it when the business connects again", () => {
  const patch = clearedLinePatch({ waPhoneNumber: "5215550001111" }, NOW);
  assert.deepEqual(patch.metadata, { [PREVIOUS_PHONE_META]: "5215550001111" });
});

test("disconnecting again before the new number is known keeps the number still waiting to be compared", () => {
  const patch = clearedLinePatch({ waPhoneNumber: null, metadata: { [PREVIOUS_PHONE_META]: "5215550001111", qrRefreshes: 2 } }, NOW);
  assert.deepEqual(patch.metadata, { [PREVIOUS_PHONE_META]: "5215550001111" });
});

test("a line without a number leaves no previous number and drops the old connection marks", () => {
  const patch = clearedLinePatch({ waPhoneNumber: null }, NOW);
  assert.deepEqual(patch.metadata, {});
});

// ── carryPreviousPhone (connect) ────────────────────────────────────────────

test("connecting again carries the previous number into the new metadata", () => {
  assert.deepEqual(carryPreviousPhone({ [PREVIOUS_PHONE_META]: "5215550001111", qrRefreshes: 3 }), {
    [PREVIOUS_PHONE_META]: "5215550001111",
  });
});

test("nothing to carry from an empty, missing or odd metadata", () => {
  assert.deepEqual(carryPreviousPhone(null), {});
  assert.deepEqual(carryPreviousPhone({}), {});
  assert.deepEqual(carryPreviousPhone("text"), {});
  assert.deepEqual(carryPreviousPhone({ [PREVIOUS_PHONE_META]: 42 }), {});
});

// ── phoneLearnedPatch (owner's rule P2) ─────────────────────────────────────

test("no previous number: learning the number changes nothing else", () => {
  assert.equal(phoneLearnedPatch({ instanceName: "x" }, "5215550002222"), null);
  assert.equal(phoneLearnedPatch(null, "5215550002222"), null);
});

test("the number is not known yet: wait, keep the previous number", () => {
  assert.equal(phoneLearnedPatch({ [PREVIOUS_PHONE_META]: "5215550001111" }, null), null);
});

test("same number again: the pause stays, only the previous number is dropped", () => {
  const patch = phoneLearnedPatch({ [PREVIOUS_PHONE_META]: "5215550001111", instanceName: "x" }, "5215550001111");
  assert.deepEqual(patch, { metadata: { instanceName: "x" } });
});

test("same number written another way (52 and 521) counts as the same line", () => {
  const patch = phoneLearnedPatch({ [PREVIOUS_PHONE_META]: "5215550001111" }, "525550001111");
  assert.deepEqual(patch, { metadata: {} });
});

test("a different number: the pause of the old number is lifted by itself", () => {
  const patch = phoneLearnedPatch({ [PREVIOUS_PHONE_META]: "5215550001111", webhookBase64: false }, "5215550009999");
  assert.deepEqual(patch, {
    metadata: { webhookBase64: false },
    riskState: "NORMAL",
    statusReason: null,
    sendingPausedAt: null,
    consecutiveFailures: 0,
  });
});

// ── isLineDisconnected ──────────────────────────────────────────────────────

test("only the disconnected mark counts as disconnected", () => {
  assert.equal(isLineDisconnected({ waStatus: DISCONNECTED }), true);
  for (const status of ["connected", "qr_pending", "qr_expired", "connecting", "disconnecting", "disconnect_failed", null]) {
    assert.equal(isLineDisconnected({ waStatus: status }), false, String(status));
  }
});

// ── Wiring ──────────────────────────────────────────────────────────────────

test("the disconnect service never deletes the WhatsApp row", () => {
  const service = src("src/lib/whatsapp-disconnect-service.ts");
  assert.doesNotMatch(service, /connectedApp\.delete/);
  assert.match(service, /clearedLinePatch\(/);
});

test("a line already marked disconnected reads as removed to the screen", () => {
  const service = src("src/lib/whatsapp-disconnect-service.ts");
  assert.match(service, /isLineDisconnected\(line\)/);
});

test("connecting again keeps the previous number in the metadata it writes", () => {
  const route = src("src/app/api/apps/connect/whatsapp/route.ts");
  assert.match(route, /carryPreviousPhone\(/);
});

test("every place that saves the line's number applies the owner's pause rule", () => {
  for (const path of [
    "src/app/api/apps/whatsapp/status/route.ts",
    "src/app/api/apps/whatsapp/config/route.ts",
    "src/app/api/internal/whatsapp/connection/route.ts",
  ]) {
    assert.match(src(path), /phoneLearnedPatch\(/, path);
  }
});

test("the apps list shows a disconnected WhatsApp line as not connected", () => {
  assert.match(src("src/app/api/apps/route.ts"), /isLineDisconnected\(/);
});

test("the WhatsApp screen says Desconectado for a kept line", () => {
  const page = src("src/app/admin/whatsapp/page.tsx");
  assert.match(page, /isLineDisconnected\(config\)/);
  assert.match(page, /t\.crm\.whatsapp\.disconnected\b/);
});
