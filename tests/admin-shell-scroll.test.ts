// #255 hotfix: opening /admin/negocio#colores-citas moved the whole admin frame up and left a black band below it.
// Cause seen in the browser: a hidden input (`sr-only`, position absolute) with no positioned ancestor is placed
// against the viewport, not against <main>, so it made the document thousands of pixels tall; the jump to the card
// (scrollIntoView, like the browser's jump to a #anchor) then scrolled the window by hundreds of pixels.
// The frame fixes it for any page: it is `relative`, so such boxes belong to the frame, and it clips with
// `overflow: clip` (not a scroll container, so no anchor can scroll it), keeping `overflow-hidden` for browsers
// without clip. Only <main> scrolls.
// Run: npx tsx --test tests/admin-shell-scroll.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const LAYOUT = readFileSync(join(process.cwd(), "src/app/admin/layout.tsx"), "utf8");

// Every className in the layout, in order, so each frame box can be checked by its role.
const classNames = Array.from(LAYOUT.matchAll(/className="([^"]*)"/g), (match) => match[1]);
const frame = classNames.find((name) => /\bh-screen\b/.test(name));
const row = classNames.find((name) => /^flex flex-1\b/.test(name));
const main = LAYOUT.match(/<main className="([^"]*)"/)?.[1];

test("the frame boxes cannot be scrolled by an anchor: clip where supported, hidden as the fallback", () => {
  for (const [label, name] of [["frame (h-screen)", frame], ["row (sidebar + main)", row]] as const) {
    assert.ok(name, `${label} not found in layout.tsx`);
    assert.match(name, /(^|\s)overflow-hidden(\s|$)/, `${label} keeps overflow-hidden for browsers without clip`);
    assert.match(name, /(^|\s)supports-\[overflow:clip\]:overflow-clip(\s|$)/, `${label} uses overflow: clip`);
  }
});

test("the frame is the containing block of absolute boxes no page positioned, so they cannot grow the document", () => {
  assert.ok(frame, "frame (h-screen) not found in layout.tsx");
  assert.match(frame, /(^|\s)relative(\s|$)/);
});

test("no other box of the frame is left as a hidden scroll container", () => {
  const hiddenOnly = classNames.filter(
    (name) => /(^|\s)overflow-hidden(\s|$)/.test(name) && !/supports-\[overflow:clip\]:overflow-clip/.test(name),
  );
  assert.deepEqual(hiddenOnly, []);
});

test("<main> stays the one box that scrolls", () => {
  assert.ok(main, "<main> not found in layout.tsx");
  assert.match(main, /(^|\s)overflow-y-auto(\s|$)/);
});

// A clipped box is not a scroll container, so as a flex item its min-height falls back to its content: without
// min-h-0 the row grew to the page's full height and <main> had nothing left to scroll (seen in the browser).
test("the row can shrink to the screen, so <main> keeps its own scroll", () => {
  assert.ok(row, "row (sidebar + main) not found in layout.tsx");
  assert.match(row, /(^|\s)min-h-0(\s|$)/);
});

// The source of the leak: a hidden input is position absolute; its own label must be `relative` so the input stays
// inside its control and never grows the document, even where the frame only has overflow-hidden (Safari before 16).
test("every hidden peer input of the colors card sits inside a relative label", () => {
  const card = readFileSync(join(process.cwd(), "src/components/admin/apps/CalendarCancelSettings.tsx"), "utf8");
  const inputs = Array.from(card.matchAll(/className="peer sr-only"/g), (match) => match.index ?? 0);
  assert.ok(inputs.length > 0, "no hidden peer input found");
  for (const at of inputs) {
    const before = card.slice(0, at);
    const label = before.slice(before.lastIndexOf("<label"));
    assert.match(label, /^<label[^>]*className="(?:[^"]*\s)?relative(?:\s|")/, `label before offset ${at} is not relative`);
  }
});
