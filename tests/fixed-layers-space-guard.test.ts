// tests/fixed-layers-space-guard.test.ts
// Ticket #248: a `fixed` layer (side panel, dialog, dark backdrop) that is a direct child of a `space-y-*` or
// `space-x-*` container must not inherit the container's spacing. Tailwind 3.4 puts that margin on every sibling that is
// not the first, also on a fixed one; with `inset-0` and no height of its own the margin shrinks the layer from the top
// (12 px under `space-y-3`, 24 px under `space-y-6`) and leaves a light strip over the dark backdrop.
// The rule lives in src/app/globals.css and clears only the margin of the container's own axis.
// Run with: npx tsx --test tests/fixed-layers-space-guard.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const CSS = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");

/** The declaration block of the rule whose selector contains `selector`, or null. */
function blockOf(selector: string): string | null {
  const at = CSS.indexOf(selector);
  if (at < 0) return null;
  const open = CSS.indexOf("{", at);
  const close = CSS.indexOf("}", open);
  return open < 0 || close < 0 ? null : CSS.slice(open + 1, close);
}

const Y = '[class*="space-y-"] > .fixed';
const X = '[class*="space-x-"] > .fixed';

test("a fixed layer under space-y-* loses the container's top and bottom margin, and only those", () => {
  const block = blockOf(Y);
  assert.ok(block, "globals.css has a rule for a fixed child of space-y-*");
  assert.match(block, /margin-top:\s*0\s*!important/);
  assert.match(block, /margin-bottom:\s*0\s*!important/, "space-y-reverse puts the spacing at the bottom");
  assert.doesNotMatch(block, /margin-(left|right|inline)/, "the other axis belongs to the layer");
  assert.doesNotMatch(block, /(^|[;\s])margin:/, "never the whole margin");
});

test("a fixed layer under space-x-* loses the container's left and right margin, and only those", () => {
  const block = blockOf(X);
  assert.ok(block, "globals.css has a rule for a fixed child of space-x-*");
  assert.match(block, /margin-left:\s*0\s*!important/);
  assert.match(block, /margin-right:\s*0\s*!important/, "space-x-reverse puts the spacing at the right");
  assert.doesNotMatch(block, /margin-(top|bottom|block)/, "the other axis belongs to the layer");
  assert.doesNotMatch(block, /(^|[;\s])margin:/, "never the whole margin");
});

test("the rule is global, not inside a component class, and says why it exists", () => {
  const at = CSS.indexOf(Y);
  assert.ok(at > 0);
  const before = CSS.slice(0, at);
  const opens = (before.match(/\{/g) ?? []).length;
  const closes = (before.match(/\}/g) ?? []).length;
  assert.equal(opens, closes, "the rule is at the top level of the file, not inside @layer or another rule");
  const note = before.slice(Math.max(0, before.lastIndexOf("/*", at)), at);
  assert.match(note, /space-/);
  assert.match(note, /fixed/);
});
