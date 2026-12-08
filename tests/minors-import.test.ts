// tests/minors-import.test.ts
// Ticket #177 (plan v2, rule 6): importing from the calendar is never blocked by the minors policy. A row without age
// gets a soft warning when the business has a policy; a minor's companion is optional and kept only under
// WITH_COMPANION. A companion that is kept must be a first name and a surname: a phrase about who comes makes the row
// invalid until it is fixed or emptied (owner, 8-dic). Calendar and database are fakes (I/O injected).
// Run with: npx tsx --test tests/minors-import.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { runImport, type ImportCoreDeps } from "../src/lib/appointment-import";
import type { CreateAppointmentInput } from "../src/lib/appointments-service";
import { checkRow, type ImportRequest } from "../src/lib/import-rows";
import { isPlausibleCompanionName, storedCompanionName, type MinorsPolicy } from "../src/lib/minors-policy";
import { rowState } from "../src/lib/import-row-state";

const NOW = new Date("2026-12-01T18:00:00.000Z");
const ctx = (minorsPolicy?: MinorsPolicy) => ({ tenantId: "t1", now: NOW, reminderLeadMinutes: 24 * 60, minorsPolicy });

const EVENT = {
  id: "a",
  status: "confirmed",
  updated: "2026-11-20T10:00:00.000Z",
  summary: "Cita",
  description: "",
  start: { dateTime: "2026-12-10T16:00:00.000Z" },
  end: { dateTime: "2026-12-10T16:30:00.000Z" },
};

const row = (overrides: Record<string, unknown> = {}) => ({
  eventId: "a",
  seen: { updated: EVENT.updated, start: EVENT.start.dateTime, end: EVENT.end.dateTime },
  name: "Leo Ruiz",
  phone: "5550001234",
  productId: "p1",
  ...overrides,
});

function fakeDeps() {
  const created: CreateAppointmentInput[] = [];
  const deps: ImportCoreDeps = {
    readEvent: async () => EVENT as never,
    linkedEventIds: async () => new Set(),
    serviceIds: async () => new Set(["p1"]),
    teamNumbers: async () => [],
    knownPatient: async () => null,
    overlapsFor: async () => ({ app: false, calendar: false }),
    guestUserId: async (key) => `user-${key}`,
    create: async (input) => {
      created.push(input);
      return { ok: true } as never;
    },
  };
  return { deps, created };
}

const request = (mode: ImportRequest["mode"], rows: unknown[]) => ({ mode, rows }) as ImportRequest;

test("a row without age is imported under every policy", async () => {
  for (const policy of ["ALLOWED", "WITH_COMPANION", "NOT_SERVED"] as const) {
    const { deps, created } = fakeDeps();
    const result = await runImport(request("import", [row()]), ctx(policy), deps);
    assert.equal(result.rows[0].outcome, "created", policy);
    assert.equal(created[0].customerAge, null);
  }
});

test("ALLOWED: no minors warning, no companion", async () => {
  const { deps, created } = fakeDeps();
  const result = await runImport(request("import", [row({ age: "9", companionName: "Ana Ruiz" })]), ctx("ALLOWED"), deps);
  assert.equal(result.rows[0].warnings, undefined);
  assert.equal(created[0].companionName, null);
});

test("a business that has not read the setting behaves as ALLOWED", async () => {
  const { deps } = fakeDeps();
  const result = await runImport(request("preview", [row()]), ctx(undefined), deps);
  assert.equal(result.rows[0].warnings, undefined);
});

test("WITH_COMPANION: a row without age enters with the age warning", async () => {
  const { deps } = fakeDeps();
  const result = await runImport(request("preview", [row()]), ctx("WITH_COMPANION"), deps);
  assert.equal(result.rows[0].outcome, "ready");
  assert.deepEqual(result.rows[0].warnings, ["minors_age_unknown"]);
  assert.equal(result.counts.warnings, 1);
});

test("WITH_COMPANION: a minor without companion enters with a warning; with one, the name is kept", async () => {
  const without = fakeDeps();
  const r1 = await runImport(request("import", [row({ age: "9" })]), ctx("WITH_COMPANION"), without.deps);
  assert.equal(r1.rows[0].outcome, "created");
  assert.deepEqual(r1.rows[0].warnings, ["minors_companion_missing"]);
  assert.equal(without.created[0].companionName, null);

  const withOne = fakeDeps();
  const r2 = await runImport(request("import", [row({ age: "9", companionName: "  Ana  Ruiz " })]), ctx("WITH_COMPANION"), withOne.deps);
  assert.equal(r2.rows[0].warnings, undefined);
  assert.equal(withOne.created[0].companionName, "Ana Ruiz");
});

test("NOT_SERVED: a minor is imported with a warning and no companion", async () => {
  const { deps, created } = fakeDeps();
  const result = await runImport(request("import", [row({ age: "9", companionName: "Ana Ruiz" })]), ctx("NOT_SERVED"), deps);
  assert.equal(result.rows[0].outcome, "created");
  assert.deepEqual(result.rows[0].warnings, ["minors_not_served"]);
  assert.equal(created[0].companionName, null);
});

test("checkRow: the companion is optional and capped like a name", () => {
  const rules = { serviceIds: new Set(["p1"]), isPast: false, minorsPolicy: "WITH_COMPANION" as const };
  const ok = checkRow({ name: "Leo Ruiz", phone: "5550001234", productId: "p1", age: "9", companionName: "Ana " + "Bea".repeat(100) }, rules);
  assert.ok(ok.ok);
  if (ok.ok) assert.equal(ok.row.companionName?.length, 120);
});

test("the screen gets the policy, sends the companion and shows the warning texts in both languages", () => {
  const read = (rel: string): string => readFileSync(path.join(__dirname, "..", rel), "utf8");
  assert.match(read("src/app/api/admin/import/events/route.ts"), /minorsPolicy: tenant\.minorsPolicy/);
  assert.match(read("src/app/api/admin/import/route.ts"), /minorsPolicy: tenant\.minorsPolicy/);
  assert.match(read("src/lib/appointment-import-data.ts"), /minorsPolicy: true/);
  assert.match(read("src/components/admin/import/useImportTable.ts"), /companionName: edit\.companion \|\| null/);
  const rows = read("src/components/admin/import/ImportRows.tsx");
  assert.match(rows, /panelMinorsNotice\(/);
  assert.match(rows, /ti\.warnMinors\[/);
  for (const file of ["es", "en", "types"]) {
    const text = read(`src/i18n/${file}.ts`);
    for (const key of ["warnMinors", "colCompanion"]) assert.match(text, new RegExp(`\\b${key}:`), `${file}: ${key}`);
  }
});

test("the companion field has a short label that fits one line and a help line that says what to write", () => {
  const read = (rel: string): string => readFileSync(path.join(__dirname, "..", rel), "utf8");
  assert.match(read("src/components/admin/import/ImportRows.tsx"), /hint=\{ti\.companionHint\}/);
  assert.match(read("src/components/admin/appointments/AppointmentFormPanel.tsx"), /t\.agenda\.form\.companionHint/);
  assert.match(read("src/i18n/types.ts"), /\bcompanionHint: string;/);
  for (const file of ["es", "en"]) {
    const text = read(`src/i18n/${file}.ts`);
    const label = text.match(/\bcolCompanion: "([^"]*)"/)?.[1] ?? "";
    assert.ok(label.length > 0 && label.length <= 24, `${file}: colCompanion fits one line (${label.length} chars)`);
    assert.equal(text.match(/\bcompanionHint: "/g)?.length, 2, `${file}: companionHint in the import and in the agenda form`);
  }
});

// ── The companion must be a name (owner, 8-dic): the same list as the bot and the web, no exception ─────────────

const minorRow = (companionName: string, extra: Record<string, unknown> = {}) => ({
  name: "Leo Ruiz",
  phone: "5550001234",
  productId: "p1",
  age: "9",
  companionName,
  ...extra,
});
const rulesFor = (minorsPolicy?: MinorsPolicy) => ({ serviceIds: new Set(["p1"]), isPast: false, minorsPolicy });

test("checkRow: a phrase or a family word as a minor's companion makes the row invalid in the companion cell", () => {
  for (const text of ["su mamá", "yo lo acompaño", "Laura Papa", "Ana"]) {
    const check = checkRow(minorRow(text), rulesFor("WITH_COMPANION"));
    assert.deepEqual(check, { ok: false, problems: [{ field: "companionName", code: "companion_not_full" }] }, text);
  }
});

test("checkRow: an empty companion, an adult, a row without age or another policy is not checked", () => {
  assert.ok(checkRow(minorRow(""), rulesFor("WITH_COMPANION")).ok, "empty stays optional");
  assert.ok(checkRow(minorRow("su mamá", { age: "18" }), rulesFor("WITH_COMPANION")).ok, "an adult keeps no companion");
  assert.ok(checkRow(minorRow("su mamá", { age: "" }), rulesFor("WITH_COMPANION")).ok, "a row without age keeps no companion");
  for (const policy of ["ALLOWED", "NOT_SERVED", undefined] as const) {
    const check = checkRow(minorRow("su mamá"), rulesFor(policy));
    assert.ok(check.ok, String(policy));
    if (check.ok) assert.equal(check.row.companionName, null, String(policy));
  }
});

test("checkRow: whatever a row keeps passes the companion rule, and only what it would keep is refused", () => {
  const texts = ["su mamá", "Laura Papa", "Ana", "Ana Ruiz", "María de la Luz Pérez", "", "yo lo acompaño"];
  for (const policy of ["ALLOWED", "WITH_COMPANION", "NOT_SERVED", undefined] as const) {
    for (const age of ["9", "18", ""]) {
      for (const text of texts) {
        const check = checkRow(minorRow(text, { age }), rulesFor(policy));
        const kept = storedCompanionName({ policy: policy ?? "ALLOWED", age: age === "" ? null : Number(age), companionName: text });
        const label = `${policy}/${age}/${text}`;
        assert.equal(check.ok, kept === null || isPlausibleCompanionName(kept), label);
        if (check.ok) assert.ok(check.row.companionName === null || isPlausibleCompanionName(check.row.companionName), label);
      }
    }
  }
});

test("import: a row with a phrase as the companion is not imported and says why", async () => {
  const { deps, created } = fakeDeps();
  const result = await runImport(request("import", [row({ age: "9", companionName: "su mamá" })]), ctx("WITH_COMPANION"), deps);
  assert.equal(result.rows[0].outcome, "invalid");
  assert.deepEqual(result.rows[0].problems, [{ field: "companionName", code: "companion_not_full" }]);
  assert.equal(created.length, 0);
  const empty = fakeDeps();
  const ok = await runImport(request("import", [row({ age: "9", companionName: "" })]), ctx("WITH_COMPANION"), empty.deps);
  assert.equal(ok.rows[0].outcome, "created", "an empty companion is still imported");
});

test("the screen checks the companion with the business policy before the box can be ticked", () => {
  const view = { importable: true, already: false, isPast: false };
  const services = new Set(["p1"]);
  const phrase = rowState(view, minorRow("su mamá"), undefined, services, "WITH_COMPANION");
  assert.equal(phrase.state, "incomplete");
  assert.equal(phrase.canTick, false);
  assert.deepEqual(phrase.problems, [{ field: "companionName", code: "companion_not_full" }]);
  assert.equal(rowState(view, minorRow("su mamá"), undefined, services, "NOT_SERVED").state, "ready");
  assert.equal(rowState(view, minorRow("Ana Ruiz"), undefined, services, "WITH_COMPANION").state, "ready");
  const answered = { outcome: "invalid" as const, problems: [{ field: "companionName" as const, code: "companion_not_full" as const }], companionName: "su mamá" };
  assert.equal(rowState(view, minorRow("Ana Ruiz"), answered, services, "WITH_COMPANION").state, "ready", "editing the companion clears the server's answer");
});

test("the import screen passes the policy, sends the companion and shows its problem under the field in both languages", () => {
  const read = (rel: string): string => readFileSync(path.join(__dirname, "..", rel), "utf8");
  const table = read("src/components/admin/import/useImportTable.ts");
  assert.match(table, /data\?\.minorsPolicy/);
  assert.match(table, /companionName: edit\.companion/);
  const rows = read("src/components/admin/import/ImportRows.tsx");
  assert.match(rows, /problemText\(problems, "companionName"\)/);
  assert.match(rows, /error=\{errors\.companion\}/);
  for (const file of ["es", "en", "types"]) assert.match(read(`src/i18n/${file}.ts`), /\bcompanion_not_full:/, file);
});
