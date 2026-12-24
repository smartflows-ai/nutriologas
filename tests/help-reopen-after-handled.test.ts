// A chat marked handled: any new written message from the patient that waits 10 minutes reopens the alert, with the bot
// on or off. Only noise stays quiet: an acknowledgement ("gracias", "ok"), a reaction, or a file alone.
import test from "node:test";
import assert from "node:assert/strict";
import { reopensHandledChat } from "../src/lib/help-follow-up";
import { customerWroteAboutHelp } from "../src/lib/help-state";
import { detectUnanswered, type HelpChatRow, type HelpDeps, type HelpTenant } from "../src/lib/help-requests";
import type { Assistant } from "../src/lib/help-routing";

const NOW = new Date("2026-12-23T16:00:00.000Z");
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60 * 1000);
const TENANT: HelpTenant = { id: "t1", slug: "demo", customDomain: null, helpEscalationMinutes: 15 };

function chat(over: Partial<HelpChatRow> = {}): HelpChatRow {
  return {
    id: "c1",
    tenantId: "t1",
    helpReason: null,
    helpPriority: 0,
    helpRequestedAt: null,
    assignedToId: null,
    helpAssigneeNotifiedAt: null,
    helpOwnerNotifiedAt: null,
    helpTakenAt: null,
    helpResolvedAt: minutesAgo(60),
    ...over,
  };
}

function fakeDeps() {
  const saved: { id: string; data: Record<string, unknown> }[] = [];
  const assistant: Assistant = { id: "a", active: true, whatsappNumber: "+5215550000000", openCount: 0, lastNotifiedAt: null };
  const deps: HelpDeps = {
    loadAssistants: async () => [assistant],
    saveChat: async (id, data) => {
      saved.push({ id, data });
    },
    sendToAssistant: async () => true,
    sendToOwner: async () => true,
  };
  return { deps, saved };
}

const run = (text: string | null, lastInboundAt: Date = minutesAgo(12), over: Partial<HelpChatRow> = {}) => {
  const f = fakeDeps();
  const source = { loadCandidates: async () => [{ chat: chat(over), tenant: TENANT, lastInboundAt, lastInboundText: text }] };
  return detectUnanswered(f.deps, source, NOW).then((result) => ({ result, saved: f.saved }));
};

test("any written message reopens a handled chat, a follow-up phrase included", () => {
  for (const text of [
    "necesito cambiar mi cita",
    "¿A qué hora abren el sábado?",
    "¿Ya me atendieron?",
    "ok pero necesito cambiar mi cita",
    "gracias, una duda más: ¿aceptan tarjeta?",
    "Hola",
    "10:30",
    "3",
    "mañana a las 5",
  ]) {
    assert.equal(reopensHandledChat(text), true, text);
  }
});

test("an acknowledgement alone does not reopen, with or without signs and capitals", () => {
  for (const text of ["gracias", "Gracias!", "muchas gracias", "ok", "OK.", "Ok gracias", "va", "listo", "Perfecto!!", "perfecto, gracias", "vale", "👍", "gracias 🙏"]) {
    assert.equal(reopensHandledChat(text), false, text);
  }
});

test("a reaction, a file alone, or an empty message does not reopen", () => {
  for (const text of ["Reacción: 👍", "Reaccionó con 👍", "[Imagen]", "[Documento]", "", "   ", null, undefined]) {
    assert.equal(reopensHandledChat(text), false, String(text));
  }
});

// The bot paused with "owner_reply" (staff wrote in the chat) or off because n8n is down: the server job still reopens.
test("handled chat, patient writes 'necesito cambiar mi cita' and waits 10 minutes: the alert reopens", async () => {
  const { result, saved } = await run("necesito cambiar mi cita", minutesAgo(10));
  assert.deepEqual(result, { checked: 1, raised: 1 });
  assert.equal(saved[0].data.helpReason, "unanswered");
});

test("handled chat, patient asks 'ya me atendieron': the alert reopens", async () => {
  const { result } = await run("¿Ya me atendieron?");
  assert.deepEqual(result, { checked: 1, raised: 1 });
});

test("handled chat, patient only says 'gracias': nothing reopens", async () => {
  const { result, saved } = await run("gracias");
  assert.deepEqual(result, { checked: 1, raised: 0 });
  assert.equal(saved.length, 0);
});

test("handled chat, last message is a file or a reaction: nothing reopens", async () => {
  for (const text of ["[Imagen]", "Reacción: 👍", null]) {
    const { result } = await run(text);
    assert.deepEqual(result, { checked: 1, raised: 0 }, String(text));
  }
});

test("handled chat, the message came before it was marked handled: nothing reopens", async () => {
  const { result, saved } = await run("necesito cambiar mi cita", minutesAgo(90));
  assert.deepEqual(result, { checked: 1, raised: 0 });
  assert.equal(saved.length, 0);
});

test("handled chat, the patient waited less than 10 minutes: not yet", async () => {
  const { result } = await run("necesito cambiar mi cita", minutesAgo(5));
  assert.deepEqual(result, { checked: 1, raised: 0 });
});

test("the 'wrote again' flag follows the same filter on a handled chat", () => {
  const handled = { priority: 0, takenAt: null, resolvedAt: minutesAgo(60) };
  assert.equal(customerWroteAboutHelp(handled, NOW, "necesito cambiar mi cita"), true);
  assert.equal(customerWroteAboutHelp(handled, NOW, "¿Ya me atendieron?"), true);
  assert.equal(customerWroteAboutHelp(handled, NOW, "gracias"), false);
  assert.equal(customerWroteAboutHelp(handled, NOW, "[Imagen]"), false);
  assert.equal(customerWroteAboutHelp(handled, minutesAgo(90), "necesito cambiar mi cita"), false);
});
