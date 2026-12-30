// The assistant screen and route: business isolation, brand and layout rules that a unit test cannot see.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(path, "utf8");

test("every count of the screen is filtered by the business", () => {
  const source = read("src/lib/assistant/today-data.ts");
  const queries = source.match(/prisma\.\w+\.count\(\{[\s\S]*?\}\)|prisma\.\w+\.findMany\(\{[\s\S]*?\}\)/g) ?? [];
  assert.ok(queries.length >= 5, `found ${queries.length}`);
  for (const query of queries) assert.match(query, /tenantId/);
  assert.match(source, /deletedAt: null/);
});

test("the chat route never returns the provider's error text", () => {
  const route = read("src/app/api/chat/route.ts");
  assert.doesNotMatch(route, /error: err\.message/);
  assert.match(route, /assistant_unavailable/);
  assert.match(route, /chatHistory\(/);
});

test("the screen fills the panel without subtracting fixed heights, on its own marker", () => {
  const page = read("src/app/admin/asistente/page.tsx");
  const layout = read("src/app/admin/layout.tsx");
  assert.match(page, /data-admin-fill/);
  assert.doesNotMatch(page, /100vh/);
  assert.doesNotMatch(page, /data-admin-wide/);
  assert.match(layout, /has-\[\[data-admin-fill\]\]:h-full/);
  assert.match(layout, /supports-\[height:100dvh\]:has-\[\[data-admin-fill\]\]:h-\[100dvh\]/);
});

test("the closed phone menu cannot take focus, and a tap on a link closes it", () => {
  const sidebar = read("src/components/admin/AdminSidebar.tsx");
  assert.match(sidebar, /-translate-x-full invisible/);
  assert.match(sidebar, /onClick=\{\(\) => setOpen\(false\)\}\s*\n\s*className=\{`flex items-center gap-3/);
});

test("signing out clears the assistant's stored conversation", () => {
  assert.match(read("src/components/admin/SignOutButton.tsx"), /clearStoredChats/);
});

test("the screen no longer guesses the business type from its name", () => {
  assert.doesNotMatch(read("src/components/chat/AssistantThinkingIndicator.tsx"), /detectBusinessType/);
});
