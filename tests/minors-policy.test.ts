// tests/minors-policy.test.ts
// Ticket #177: per-business policy for minors when booking. Pure rule, no I/O.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ADULT_AGE,
  cleanCompanionName,
  decideMinors,
  isMinor,
  minorsPolicyOf,
  minorsRuleNoticeOf,
  panelMinorsNotice,
  showsAgeUnknown,
  storedCompanionName,
} from "@/lib/minors-policy";

test("adult age is fixed at 18", () => {
  assert.equal(ADULT_AGE, 18);
});

test("isMinor: 0 to 17 is a minor, 18 is not, unknown is not", () => {
  assert.equal(isMinor(0), true);
  assert.equal(isMinor(17), true);
  assert.equal(isMinor(18), false);
  assert.equal(isMinor(45), false);
  assert.equal(isMinor(null), false);
});

test("minorsPolicyOf: unknown or missing values fall back to ALLOWED", () => {
  assert.equal(minorsPolicyOf("WITH_COMPANION"), "WITH_COMPANION");
  assert.equal(minorsPolicyOf("NOT_SERVED"), "NOT_SERVED");
  assert.equal(minorsPolicyOf("ALLOWED"), "ALLOWED");
  assert.equal(minorsPolicyOf(undefined), "ALLOWED");
  assert.equal(minorsPolicyOf(null), "ALLOWED");
  assert.equal(minorsPolicyOf("yes"), "ALLOWED");
});

test("cleanCompanionName: empty and blank count as not sent", () => {
  assert.equal(cleanCompanionName(""), null);
  assert.equal(cleanCompanionName("   "), null);
  assert.equal(cleanCompanionName(undefined), null);
  assert.equal(cleanCompanionName(42), null);
  assert.equal(cleanCompanionName("  Ana   Ruiz "), "Ana Ruiz");
});

test("policy ALLOWED: books as today for any age, companion never kept", () => {
  for (const age of [null, 0, 9, 17, 18, 40]) {
    assert.deepEqual(decideMinors({ policy: "ALLOWED", age, companionName: "Ana Ruiz" }), {
      kind: "book",
      companionName: null,
    });
  }
});

test("policy WITH_COMPANION: unknown age books and carries the general rule (#247 rule 4)", () => {
  assert.deepEqual(decideMinors({ policy: "WITH_COMPANION", age: null, companionName: "Ana Ruiz" }), {
    kind: "book",
    companionName: null,
    ruleNotice: "companion",
  });
});

test("policy WITH_COMPANION: adult books without companion, even if one was sent", () => {
  assert.deepEqual(decideMinors({ policy: "WITH_COMPANION", age: 18, companionName: "Ana Ruiz" }), {
    kind: "book",
    companionName: null,
  });
});

test("policy WITH_COMPANION: minor without companion (empty or blank) is companion_required", () => {
  for (const companionName of [undefined, null, "", "   "]) {
    assert.deepEqual(decideMinors({ policy: "WITH_COMPANION", age: 17, companionName }), {
      kind: "companion_required",
    });
  }
});

test("policy WITH_COMPANION: minor with a one-word companion needs the full name", () => {
  assert.deepEqual(decideMinors({ policy: "WITH_COMPANION", age: 9, companionName: "Ana" }), {
    kind: "companion_full_name_required",
  });
});

test("policy WITH_COMPANION: a phrase about who comes is not a companion's name (P8, owner 7-dic)", () => {
  for (const companionName of [
    "yo lo acompaño",
    "Yo la acompaño",
    "su mamá",
    "Mi Mamá",
    "la abuela",
    "voy yo",
    "su tía Ana",
    "Ana su mamá",
    "my mom",
    "el papá",
    "Persona Adulta",
    "ella misma",
    "con ella",
    "lo llevo yo",
    "su servidor",
    "un familiar",
    "alguien mayor",
  ]) {
    assert.deepEqual(
      decideMinors({ policy: "WITH_COMPANION", age: 8, companionName }),
      { kind: "companion_full_name_required" },
      companionName,
    );
  }
});

test("policy WITH_COMPANION: real names with particles, accents or compound surnames still book", () => {
  for (const companionName of [
    "Ana Ruiz",
    "María de la Luz Pérez",
    "José Ángel Mayor",
    "Lucía Hernández-Soto",
    "Ma. Elena Ortiz",
    "Mohamed El Fassi",
    // Short words that are also names or surnames in some language (arch's review, 7-dic): never on the list.
    "Ella Martínez",
    "Ana Lo Presti",
    "Minh Le",
    "Su Lin",
    "Ira Flores",
    "My Nguyen",
    "Mi Ran Kim",
    "Tu Anh Tran",
  ]) {
    const decision = decideMinors({ policy: "WITH_COMPANION", age: 8, companionName });
    assert.equal(decision.kind, "book", companionName);
  }
});

test("policy WITH_COMPANION: minor aged 0 with a full companion books and keeps the name", () => {
  assert.deepEqual(decideMinors({ policy: "WITH_COMPANION", age: 0, companionName: " Ana  Ruiz " }), {
    kind: "book",
    companionName: "Ana Ruiz",
  });
});

test("policy NOT_SERVED: unknown age books with the general rule, minor is not served, adult books", () => {
  assert.deepEqual(decideMinors({ policy: "NOT_SERVED", age: null }), {
    kind: "book",
    companionName: null,
    ruleNotice: "not_served",
  });
  assert.deepEqual(decideMinors({ policy: "NOT_SERVED", age: 17, companionName: "Ana Ruiz" }), {
    kind: "not_served",
  });
  assert.deepEqual(decideMinors({ policy: "NOT_SERVED", age: 18 }), { kind: "book", companionName: null });
});

test("panelMinorsNotice: warns and never blocks", () => {
  assert.equal(panelMinorsNotice({ policy: "ALLOWED", age: 9, companionName: null }), null);
  assert.equal(panelMinorsNotice({ policy: "WITH_COMPANION", age: 30, companionName: null }), null);
  assert.equal(panelMinorsNotice({ policy: "WITH_COMPANION", age: null, companionName: null }), "age_unknown");
  assert.equal(panelMinorsNotice({ policy: "NOT_SERVED", age: null, companionName: null }), "age_unknown");
  assert.equal(panelMinorsNotice({ policy: "WITH_COMPANION", age: 9, companionName: "" }), "companion_missing");
  assert.equal(panelMinorsNotice({ policy: "WITH_COMPANION", age: 9, companionName: "Ana Ruiz" }), null);
  assert.equal(panelMinorsNotice({ policy: "NOT_SERVED", age: 9, companionName: null }), "minor_not_served");
});

test("storedCompanionName: kept only for a minor under WITH_COMPANION", () => {
  assert.equal(storedCompanionName({ policy: "WITH_COMPANION", age: 9, companionName: " Ana Ruiz " }), "Ana Ruiz");
  assert.equal(storedCompanionName({ policy: "WITH_COMPANION", age: 9, companionName: "Ana" }), "Ana");
  assert.equal(storedCompanionName({ policy: "WITH_COMPANION", age: 18, companionName: "Ana Ruiz" }), null);
  assert.equal(storedCompanionName({ policy: "WITH_COMPANION", age: null, companionName: "Ana Ruiz" }), null);
  assert.equal(storedCompanionName({ policy: "ALLOWED", age: 9, companionName: "Ana Ruiz" }), null);
  assert.equal(storedCompanionName({ policy: "NOT_SERVED", age: 9, companionName: "Ana Ruiz" }), null);
});

test("showsAgeUnknown: label only when the policy is not ALLOWED and the age is missing", () => {
  assert.equal(showsAgeUnknown("ALLOWED", null), false);
  assert.equal(showsAgeUnknown("WITH_COMPANION", null), true);
  assert.equal(showsAgeUnknown("NOT_SERVED", null), true);
  assert.equal(showsAgeUnknown("WITH_COMPANION", 9), false);
});

test("minorsRuleNoticeOf: the general rule of the business, only with an unknown age (#247 rule 4)", () => {
  assert.equal(minorsRuleNoticeOf("WITH_COMPANION", null), "companion");
  assert.equal(minorsRuleNoticeOf("NOT_SERVED", null), "not_served");
  assert.equal(minorsRuleNoticeOf("WITH_COMPANION", 9), null);
  assert.equal(minorsRuleNoticeOf("NOT_SERVED", 30), null);
  assert.equal(minorsRuleNoticeOf("ALLOWED", null), null);
});
