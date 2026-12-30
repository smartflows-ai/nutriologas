// Fixes of the review of the assistant: error leaks, spent tokens, time limit, month figures and sign-out.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findLeak } from "@/lib/ai/reply-guard";
import { attendedFigures, summaryRange } from "@/lib/ai/agenda-stats";
import { callOpenRouterWithCascade } from "@/lib/ai/openrouter";

const read = (path: string) => readFileSync(path, "utf8");

test("a failed query or a tool name is a leak even when the tool results contain it", () => {
  assert.ok(findLeak('{"error": "No se pudo"}', '{"error":"No se pudo consultar"} {"error": "x"}'));
  assert.ok(findLeak("Usa get_appointments", "get_appointments"));
});

test("this month is the calendar month, the other periods stay as they were", () => {
  assert.deepEqual(summaryRange("month", "2026-12-30"), { fromKey: "2026-12-01", toKey: "2026-12-30" });
  assert.deepEqual(summaryRange("week", "2026-12-30"), { fromKey: "2026-12-24", toKey: "2026-12-30" });
});

test("attended counts past visits without cancellations or no-shows, and each person once", () => {
  const at = (iso: string, status: string, patientKey: string | null, extra: object = {}) =>
    ({ appointmentDate: new Date(iso), status, patientKey, customerName: null, userId: "admin", petId: null, ...extra });
  const figures = attendedFigures([
    at("2026-12-01T10:00:00Z", "COMPLETED", "1"),
    at("2026-12-02T10:00:00Z", "CONFIRMED", "1"),
    at("2026-12-03T10:00:00Z", "PENDING", null, { customerName: "Ana " }),
    at("2026-12-03T11:00:00Z", "NO_SHOW", "2"),
    at("2026-12-04T10:00:00Z", "CANCELLED", "3"),
    at("2026-12-31T10:00:00Z", "CONFIRMED", "4"),
  ], new Date("2026-12-30T12:00:00Z"));
  assert.deepEqual(figures, { visitsAttended: 3, peopleAttended: 2 });
});

async function withModels(models: string, fetcher: typeof fetch, run: () => Promise<void>) {
  const before = { fetch: globalThis.fetch, key: process.env.OPENROUTER_API_KEY, models: process.env.OPENROUTER_MODELS };
  process.env.OPENROUTER_API_KEY = "test";
  process.env.OPENROUTER_MODELS = models;
  globalThis.fetch = fetcher;
  try {
    await run();
  } finally {
    globalThis.fetch = before.fetch;
    process.env.OPENROUTER_API_KEY = before.key;
    process.env.OPENROUTER_MODELS = before.models;
  }
}

test("the tokens of an empty answer are reported, so their cost can be recorded", async () => {
  const wasted: unknown[] = [];
  await withModels("mute/model,talking/model", (async (_url: unknown, init: RequestInit) => {
    const mute = JSON.parse(String(init.body)).model === "mute/model";
    return new Response(JSON.stringify({ choices: [{ message: { content: mute ? "" : "Hola" } }], usage: { prompt_tokens: 7, completion_tokens: 3 } }));
  }) as typeof fetch, async () => {
    await callOpenRouterWithCascade([{ role: "user", content: "hola" }], "s", { onWasted: (usage) => wasted.push(usage) });
  });
  assert.deepEqual(wasted, [{ model: "mute/model", promptTokens: 7, completionTokens: 3 }]);
});

test("once the question's own time is over no other model is asked", async () => {
  const asked: string[] = [];
  const over = AbortSignal.abort();
  await withModels("one/model,two/model", (async (_url: unknown, init: RequestInit) => {
    asked.push(JSON.parse(String(init.body)).model);
    init.signal?.throwIfAborted();
    return new Response("{}");
  }) as typeof fetch, async () => {
    await assert.rejects(callOpenRouterWithCascade([{ role: "user", content: "hola" }], "s", { signal: over }));
  });
  assert.deepEqual(asked, ["one/model"]);
});

test("the route refuses a business with the assistant off, limits the time and records unbilled cost", () => {
  const route = read("src/app/api/chat/route.ts");
  assert.match(route, /isAssistantEnabled/);
  assert.match(route, /export const maxDuration/);
  assert.match(route, /recordProviderCost\(/);
  // Provider cost only: the business is not billed for an answer it did not get.
  const record = read("src/lib/credits.ts").split("export async function recordProviderCost")[1].split("\n}")[0];
  assert.doesNotMatch(record, /totalCostUsd/);
});

test("every sign-out clears the stored conversation, and pending orders are counted apart from the list", () => {
  const navbar = read("src/components/shop/Navbar.tsx");
  assert.equal(navbar.match(/clearStoredChats\(/g)?.length, navbar.match(/signOut\(\{/g)?.length);
  assert.match(read("src/lib/ai/execute-tool.ts"), /prisma\.order\.count\(/);
});
