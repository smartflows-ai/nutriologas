// The waiting line moves forward with time, so a long answer does not look frozen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { THINKING_STEPS, thinkingStep } from "@/lib/assistant/thinking";
import { es } from "@/i18n/es";
import { en } from "@/i18n/en";

test("the message advances with the wait and stays on the last one", () => {
  assert.deepEqual([0, 3000, 6000, 9000, 12000, 15000, 21000, 600000].map(thinkingStep), [0, 1, 2, 3, 4, 5, 6, 6]);
});

test("every step has its own text in both languages", () => {
  for (const dictionary of [es, en]) {
    const texts = THINKING_STEPS.map(({ key }) => dictionary.crm.assistant.chat.thinkingSteps[key]);
    assert.equal(new Set(texts.filter(Boolean)).size, THINKING_STEPS.length);
  }
});
