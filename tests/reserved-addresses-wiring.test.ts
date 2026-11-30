// tests/reserved-addresses-wiring.test.ts
// Every path that creates an account with a password and a new address applies the rule "the internal placeholder
// addresses cannot be registered". A new path that writes a password fails this test until it is listed here with
// the rule applied or the reason it does not need it. Reads the source (no database).
// Run with: npx tsx --test tests/reserved-addresses-wiring.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const ROOT = path.join(__dirname, "..");
const SRC = path.join(ROOT, "src");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(name) ? [path.relative(ROOT, full)] : [];
  });
}

/** The files that write a password to an account, and why each one is safe. */
const PASSWORD_WRITERS: Record<string, string> = {
  // Applies the rule before creating the owner.
  "src/app/api/tenants/register/route.ts": "rule",
  // Applies the rule in createStaffUser (src/lib/staff-users.ts) before this insert.
  "src/lib/staff-users-data.ts": "rule in staff-users.ts",
  // Customer sign-up is off (ticket #151): the route answers 404. Re-enabling it must bring the rule (test below).
  "src/app/api/auth/register/route.ts": "off",
  // Only the signed-in person's own account: a placeholder account has no password, so it never has a session.
  "src/lib/password-change-data.ts": "own account only",
  // Only owners and staff, found by role; their accounts are created with the rule.
  "src/lib/password-reset-data.ts": "owners and staff only",
};

test("the files that write a password to an account are exactly the known ones", () => {
  const writers = sourceFiles(SRC).filter((file) => {
    // Reading the field in a query ("passwordHash: true" in a select) is not writing it: the import reads it only to
    // refuse a real account before linking a visit.
    const text = read(file).replace(/passwordHash:\s*true\b/g, "");
    return /passwordHash/.test(text) && /\b(user|tx\.user)\.(create|update|updateMany|upsert)\(|tx\.user\.create\(args\)/.test(text);
  });
  assert.deepEqual(writers.sort(), Object.keys(PASSWORD_WRITERS).sort());
});

test("business sign-up refuses an internal placeholder address with the usual 'email not valid' answer", () => {
  const route = read("src/app/api/tenants/register/route.ts");
  const rule = route.search(/if \(isReservedEmail\(email\)\) return apiError\("email_invalid", 400\);/);
  const insert = route.search(/tx\.user\.create\(/);
  assert.ok(rule > 0 && rule < insert, "the rule must run before the owner is created");
});

test("business sign-up asks for an address with the shape of an email", () => {
  assert.match(read("src/app/api/tenants/register/route.ts"), /if \(!z\.string\(\)\.email\(\)\.safeParse\(String\(email\)\.trim\(\)\)\.success\) return apiError\("email_invalid", 400\);/);
});

test("staff creation refuses an internal placeholder address before anything is created", () => {
  const source = read("src/lib/staff-users.ts");
  const body = source.slice(source.indexOf("export async function createStaffUser"));
  const rule = body.search(/if \(isReservedEmail\(email\)\) return \{ ok: false, reason: "email_invalid" \};/);
  const insert = body.search(/createStaffWithinLimit\(/);
  assert.ok(rule > 0 && rule < insert);
});

test("customer sign-up stays off, or brings the rule if it is turned back on", () => {
  const route = read("src/app/api/auth/register/route.ts");
  const live = route.split("/*")[0];
  const off = /export async function POST\(\) \{\s*return new Response\(null, \{ status: 404 \}\);\s*\}/.test(live);
  assert.ok(off || /isReservedEmail\(/.test(live), "a live customer sign-up must refuse the internal placeholder addresses");
});
