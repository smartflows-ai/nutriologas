// A thumbs-up or OK emoji alone is a clear yes (plan fix/bot-un-solo-turno). Any other emoji is not.
import test from "node:test";
import assert from "node:assert/strict";
import { isClearConfirmation } from "../src/lib/confirmation-words";

test("a thumbs-up, OK or check emoji alone confirms, with or without a skin tone", () => {
  for (const text of ["👍", "👍🏽", "👌", "✅", "👍 ", " ✅ "]) {
    assert.equal(isClearConfirmation(text), true, JSON.stringify(text));
  }
});

test("an emoji that is not a yes does not confirm", () => {
  for (const text of ["😂", "❤️", "🙏", "😢", "👎", "🤔"]) {
    assert.equal(isClearConfirmation(text), false, JSON.stringify(text));
  }
});

test("a yes with a question mark, or a no, is not a confirmation", () => {
  assert.equal(isClearConfirmation("👍?"), false);
  assert.equal(isClearConfirmation("👎 no puedo"), false);
});
