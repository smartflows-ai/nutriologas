// Releasing a chat (mark handled, or the owner's row in the open chat) is one rule for every business.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { visibleCapabilities } from "../src/lib/capabilities";

const VERTICALS = ["ECOMMERCE", "HEALTH", "VETERINARY", "TOURISM", "SERVICES", "PET_CARE", "TRAVEL", "GENERAL", null];
const read = (path: string) => readFileSync(path, "utf8");

const HELP_ROUTE = "src/app/api/apps/whatsapp/chats/[id]/help/route.ts";
const RELEASE_FILES = [
  "src/lib/help-actions.ts",
  HELP_ROUTE,
  "src/components/admin/whatsapp/AssignSelect.tsx",
  "src/components/admin/whatsapp/AssignedBar.tsx",
];

test("the release rule and its controls never read the business vertical", () => {
  const names = new RegExp(`vertical|${VERTICALS.filter(Boolean).join("|")}`);
  for (const file of RELEASE_FILES) assert.equal(names.test(read(file)), false, file);
});

test("the Mark handled button of the help route releases the chat", () => {
  assert.ok(read(HELP_ROUTE).includes("handledPatch("));
});

test("the assignment notice only speaks of a chat that still needs help", () => {
  const source = read("src/app/api/apps/whatsapp/help-count/route.ts");
  assert.ok(/assignedToId: userId, helpPriority: \{ gt: 0 \}, helpAssignedAt/.test(source));
});

test("every vertical has the WhatsApp screen, with booking on and off", () => {
  for (const vertical of VERTICALS) {
    for (const isBookingEnabled of [true, false]) {
      const ids = visibleCapabilities({
        vertical: vertical ?? "",
        plan: "START",
        isBookingEnabled,
        isAssistantEnabled: false,
        isTriageEnabled: false,
        connectedApps: ["WHATSAPP"],
        enabledTools: [],
      }).map((c) => c.id);
      assert.ok(ids.includes("whatsapp"), `${vertical} booking=${isBookingEnabled}`);
    }
  }
});
