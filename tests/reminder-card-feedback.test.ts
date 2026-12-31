// What a person sees after touching "Cuándo se envían" and the message editor. Wiring checks on the source.
// Run: npx tsx --test tests/reminder-card-feedback.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (file: string) => readFileSync(`src/components/admin/whatsapp/messages/${file}`, "utf8");

test("the question, the clash and 'saved' show under the control that was touched", () => {
  const card = read("ReminderTimingBlock.tsx");
  for (const slot of ["switches", "request", "release", "reminder", "rules"]) assert.ok(card.includes(`{feedback("${slot}")}`), slot);
  assert.match(card, /scrollIntoView\(\{ block: "nearest" \}\)/);
});

test("the editor previews the request with the visit lines the real send adds", () => {
  const editor = read("MessageEditor.tsx");
  assert.match(editor, /field === "confirmationTemplate" && !hasVisitDetailTags/);
  assert.match(editor, /confirmationDetails/);
});
