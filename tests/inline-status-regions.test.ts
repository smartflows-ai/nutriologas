// tests/inline-status-regions.test.ts
// InlineStatus announces each message from one live region only: "Saving…" and "Saved" from the polite status,
// an error from its own alert. The two regions are siblings, never one inside the other, so a screen reader
// does not read the error twice. The role each state takes is tested in feedback-logic.test.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const CODE = readFileSync(join(process.cwd(), "src/components/ui/feedback/InlineStatus.tsx"), "utf8");

/** The source of the element that carries `role="<role>"`, from its opening tag to its matching closing tag. */
function elementWithRole(code: string, role: string): string {
  const marker = `role="${role}"`;
  const at = code.indexOf(marker);
  assert.ok(at > 0, `${marker} is present`);
  const start = code.lastIndexOf("<", at);
  const tag = /^<([a-zA-Z]+)/.exec(code.slice(start))?.[1];
  assert.ok(tag, `${marker} sits on an element`);
  const tags = new RegExp(`<${tag}\\b|</${tag}>`, "g");
  tags.lastIndex = start;
  let depth = 0;
  for (let found = tags.exec(code); found; found = tags.exec(code)) {
    depth += found[0].startsWith("</") ? -1 : 1;
    if (depth === 0) return code.slice(start, found.index + found[0].length);
  }
  assert.fail(`${marker} element is closed`);
}

test("InlineStatus has exactly one status region and one alert region", () => {
  assert.equal(CODE.split('role="status"').length - 1, 1);
  assert.equal(CODE.split('role="alert"').length - 1, 1);
});

test("the error alert is not nested inside the status region", () => {
  assert.doesNotMatch(elementWithRole(CODE, "status"), /role="alert"/);
});

test("the status region is not nested inside the error alert", () => {
  assert.doesNotMatch(elementWithRole(CODE, "alert"), /role="status"/);
});
