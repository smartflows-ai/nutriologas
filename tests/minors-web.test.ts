// tests/minors-web.test.ts
// Ticket #177: the minors policy in the public booking (/agendar and POST /api/appointments). The pure mapping, the
// public response without the companion (#67 must not get worse) and the wiring, read from the source.
// Run with: npx tsx --test tests/minors-web.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { minorsWebError, omitCompanion } from "../src/lib/minors-policy";

const read = (rel: string): string => readFileSync(path.join(__dirname, "..", rel), "utf8");
const ROUTE = read("src/app/api/appointments/route.ts");
const FLOW = read("src/components/shop/BookingFlow.tsx");
const PAGE = read("src/app/(public)/agendar/[slug]/page.tsx");

test("minorsWebError: one coded error per refusal, none when it books", () => {
  assert.equal(minorsWebError({ kind: "book", companionName: null }), null);
  assert.equal(minorsWebError({ kind: "companion_required" }), "companion_required");
  assert.equal(minorsWebError({ kind: "companion_full_name_required" }), "companion_full_name_required");
  assert.equal(minorsWebError({ kind: "not_served" }), "minors_not_served");
});

test("omitCompanion: the public answer never carries the companion's name, and the rest stays", () => {
  const visit = { id: "a1", customerName: "Leo Ruiz", companionName: "Ana Ruiz", customerAge: 9 };
  const view = omitCompanion(visit);
  assert.equal("companionName" in view, false);
  assert.deepEqual(view, { id: "a1", customerName: "Leo Ruiz", customerAge: 9 });
  assert.equal(visit.companionName, "Ana Ruiz", "the original object is not changed");
});

test("the public route reads the policy and decides after the age, before the limit and any write", () => {
  assert.match(ROUTE, /minorsPolicy: true/);
  const decideAt = ROUTE.indexOf("decideMinors(");
  assert.ok(decideAt > 0, "POST /api/appointments calls decideMinors");
  assert.ok(decideAt > ROUTE.indexOf("createFromPanel("), "the panel booking has its own rule (warn, never block)");
  assert.ok(decideAt > ROUTE.indexOf('apiError("age_invalid"'), "after the age is read");
  assert.doesNotMatch(ROUTE, /apiError\("age_required"/, "the age is optional (#247)");
  assert.ok(decideAt < ROUTE.indexOf("checkWebVisitLimit("), "before the visit limit");
  assert.ok(decideAt < ROUTE.indexOf("prisma.user.create("), "before the guest account");
  assert.ok(decideAt < ROUTE.indexOf("createAppointment({"), "before the visit (policy NOT_SERVED creates nothing)");
  assert.match(ROUTE, /minorsWebError\(/);
});

test("the public route stores the companion only through the decision and answers without it", () => {
  assert.match(ROUTE, /companionName: minors\.companionName/);
  assert.match(ROUTE, /NextResponse\.json\(\{ \.\.\.omitCompanion\(result\.appointment\), ruleNotice: minors\.ruleNotice \?\? null \}, \{ status: 201 \}\)/);
  assert.doesNotMatch(ROUTE, /NextResponse\.json\(result\.appointment,/);
});

test("the page passes the policy and the form sends the companion and shows the coded errors", () => {
  assert.match(PAGE, /minorsPolicy: true/);
  assert.match(PAGE, /minorsPolicy: minorsPolicyOf\(tenant\.minorsPolicy\)/);
  assert.match(FLOW, /companionName: /);
  assert.match(FLOW, /decideMinors\(/);
  assert.match(FLOW, /translateApiError\(t, data\.error\)/);
});

test("every new text exists in both languages and in the types", () => {
  for (const file of ["es", "en", "types"]) {
    const text = read(`src/i18n/${file}.ts`);
    for (const key of ["companion_required", "companion_full_name_required", "minors_not_served", "companionNotice", "companionName", "minorsNotServedNotice"]) {
      assert.match(text, new RegExp(`\\b${key}:`), `${file}: ${key}`);
    }
  }
});

test("the web texts are neutral for any business: no word of one vertical", () => {
  for (const file of ["es", "en"]) {
    const text = read(`src/i18n/${file}.ts`);
    for (const key of ["companion_required", "companion_full_name_required", "minors_not_served", "companionNotice", "minorsNotServedNotice"]) {
      const line = text.split("\n").find((l) => new RegExp(`\\b${key}:`).test(l)) ?? "";
      assert.doesNotMatch(line, /paciente|patient|consultorio|cl[ií]nica|clinic|doctor|mascota|pet\b/i, `${file}: ${key}`);
    }
  }
});

test("the public booking door never reads the patient's record (#247, privacy)", () => {
  // POST /api/appointments has no session: whoever types a phone would get that person's age or birth year back
  // (in the saved row, in the refusal that says the phone belongs to a minor, in the event text). It decides and
  // saves only what the request wrote. Panel and bot copy the record; this door does not.
  const src = readFileSync(path.join(process.cwd(), "src/app/api/appointments/route.ts"), "utf8");
  assert.doesNotMatch(src, /getKnownPatient/);
  assert.match(src, /said\.kind === "set" \? said\.stored : NO_AGE/);
});
