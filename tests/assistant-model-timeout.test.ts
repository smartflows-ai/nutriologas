// A model that never answers must not leave the assistant waiting: the next one in the stack is asked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { callOpenRouterWithCascade } from "@/lib/ai/openrouter";

test("a silent model is dropped after the time limit and the next one answers", async () => {
  const before = { fetch: globalThis.fetch, key: process.env.OPENROUTER_API_KEY, models: process.env.OPENROUTER_MODELS };
  process.env.OPENROUTER_API_KEY = "test";
  process.env.OPENROUTER_MODELS = "slow/model,fast/model";
  const asked: string[] = [];
  globalThis.fetch = (async (_url: unknown, init: RequestInit) => {
    const { model } = JSON.parse(String(init.body));
    asked.push(model);
    if (model === "fast/model") return new Response(JSON.stringify({ choices: [] }));
    return new Promise((_resolve, reject) => {
      const guard = setTimeout(() => reject(new Error("the request had no time limit")), 2000);
      init.signal?.addEventListener("abort", () => { clearTimeout(guard); reject(new Error("aborted")); });
    });
  }) as typeof fetch;

  try {
    const started = Date.now();
    await callOpenRouterWithCascade([{ role: "user", content: "hola" }], "s", { timeoutMs: 50 });
    assert.deepEqual(asked, ["slow/model", "fast/model"]);
    assert.ok(Date.now() - started < 1500);
  } finally {
    globalThis.fetch = before.fetch;
    process.env.OPENROUTER_API_KEY = before.key;
    process.env.OPENROUTER_MODELS = before.models;
  }
});

test("a model that answers nothing is skipped for the next one", async () => {
  const before = { fetch: globalThis.fetch, key: process.env.OPENROUTER_API_KEY, models: process.env.OPENROUTER_MODELS };
  process.env.OPENROUTER_API_KEY = "test";
  process.env.OPENROUTER_MODELS = "mute/model,talking/model";
  globalThis.fetch = (async (_url: unknown, init: RequestInit) => {
    const { model } = JSON.parse(String(init.body));
    const content = model === "talking/model" ? "Hola" : "";
    return new Response(JSON.stringify({ choices: [{ message: { content } }] }));
  }) as typeof fetch;

  try {
    const result = await callOpenRouterWithCascade([{ role: "user", content: "hola" }], "s");
    assert.equal(result.data.choices[0].message.content, "Hola");
  } finally {
    globalThis.fetch = before.fetch;
    process.env.OPENROUTER_API_KEY = before.key;
    process.env.OPENROUTER_MODELS = before.models;
  }
});
