// tests/settings-save-feedback.test.ts
// Settings part of plan .claude/plans/confirmaciones-ui.plan.md (group C).
// Every settings card shows the result of its save the same way: "Saved" with a check mark beside the button, on its
// right, and the translated error there too (useAction + InlineStatus). A double click saves once, and no card keeps
// its own hand-made "saved" text or shows a raw server message. Reads the source (no database).
// Run with: npx tsx --test tests/settings-save-feedback.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.join(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

const CARDS = [
  "src/components/admin/ReminderSettingsCard.tsx",
  "src/components/admin/ReminderMessagesCard.tsx",
  "src/app/admin/apariencia/page.tsx",
  "src/app/admin/negocio/page.tsx",
];

for (const rel of CARDS) {
  const code = read(rel);

  test(`${rel}: saves once through useAction and shows the result with InlineStatus`, () => {
    assert.match(code, /from ["']@\/components\/ui\/feedback\/useAction["']/);
    assert.match(code, /<InlineStatus\b/);
    assert.match(code, /disabled=\{save\.busy\b/, "the button is off while it saves, so a double click saves once");
  });

  test(`${rel}: no hand-made "saved" state, timer or raw error text`, () => {
    assert.doesNotMatch(code, /setSaved\(/);
    assert.doesNotMatch(code, /setTimeout\(\(\) => setSaved/);
    assert.doesNotMatch(code, /\berr(or)?\.message\b/);
    assert.doesNotMatch(code, /translateApiError\(t, data\.error\)/);
  });

  test(`${rel}: the status sits beside the button, on its right`, () => {
    const button = code.lastIndexOf("disabled={save.busy");
    const status = code.indexOf("<InlineStatus", button);
    assert.ok(button > 0 && status > button, "InlineStatus comes after the save button");
  });
}

test("the reminder cards drop their hand-made red error boxes", () => {
  for (const rel of CARDS.slice(0, 2)) assert.doesNotMatch(read(rel), /rounded-xl bg-red-50/);
});

test("the appearance page says Saved only after the server said yes", () => {
  const code = read("src/app/admin/apariencia/page.tsx");
  assert.match(code, /if \(!res\.ok\)/);
  assert.doesNotMatch(code, /savedBtn/);
});

test("a failed logo upload shows the translated text, never the server's message", () => {
  const code = read("src/app/admin/negocio/page.tsx");
  assert.doesNotMatch(code, /errData\.error/);
  assert.match(code, /t\.businessUi\.logoUploadError/);
});
