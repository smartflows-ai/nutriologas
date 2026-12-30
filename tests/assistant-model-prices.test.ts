// The margin report needs the real price of the models in use, also when the answer carries a dated id.
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeProviderCost } from "@/lib/credits";

test("the assistant's paid models are priced at what the provider charges", () => {
  for (const model of ["anthropic/claude-haiku-5.5", "anthropic/claude-haiku-5.5-20261007", "openai/gpt-6-luna"]) {
    assert.ok(Math.abs(computeProviderCost(1_000_000, 1_000_000, model) - 0.6) < 1e-9, model);
  }
});
