// tests/maps-browser-guard.test.ts
// Ticket #206: the map of Negocio opens the page policy (CSP) to Google Maps by exact hosts only, keeps the server key
// out of the browser, and is loaded only by the Negocio address card (never by sign-up). Adding a host to script-src
// without updating this list fails here on purpose. Reads the source and the config; no network.
// Run with: npx tsx --test tests/maps-browser-guard.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = path.join(__dirname, "..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

async function policy(): Promise<Map<string, string[]>> {
  const config = (await import(pathToFileURL(path.join(ROOT, "next.config.mjs")).href)).default;
  const rules: { source: string; headers: { key: string; value: string }[] }[] = await config.headers();
  const all = rules.find((rule) => rule.source === "/(.*)");
  const csp = all?.headers.find((header) => header.key === "Content-Security-Policy")?.value ?? "";
  return new Map(
    csp.split(";").map((directive) => {
      const [name, ...sources] = directive.trim().split(/\s+/);
      return [name, sources] as [string, string[]];
    })
  );
}

test("script-src is exactly the reviewed list: the map adds maps.googleapis.com and no wildcard", async () => {
  assert.deepEqual((await policy()).get("script-src"), [
    "'self'",
    "'unsafe-inline'",
    "'unsafe-eval'",
    "https://pay.conekta.com",
    "https://www.paypal.com",
    "https://www.sandbox.paypal.com",
    "https://www.googletagmanager.com",
    "https://js.stripe.com",
    "https://maps.googleapis.com",
  ]);
});

test("the map's images and calls use exact Google Maps hosts", async () => {
  const csp = await policy();
  for (const host of ["https://maps.googleapis.com", "https://maps.gstatic.com"]) {
    assert.ok(csp.get("img-src")?.includes(host), `img-src lacks ${host}`);
  }
  assert.ok(csp.get("connect-src")?.includes("https://maps.googleapis.com"));
  for (const directive of ["script-src", "img-src", "connect-src"]) {
    const wild = (csp.get(directive) ?? []).filter((source) => /\*\.(google|googleapis|gstatic|ggpht|googleusercontent)\./.test(source));
    assert.deepEqual(wild, [], `${directive} has a Google wildcard`);
  }
});

test("frames stay as they were: the map is not an iframe", async () => {
  assert.deepEqual((await policy()).get("frame-src"), [
    "https://pay.conekta.com",
    "https://www.paypal.com",
    "https://www.sandbox.paypal.com",
    "https://js.stripe.com",
    "https://hooks.stripe.com",
  ]);
  assert.match(read("next.config.mjs"), /key: "X-Frame-Options",\s*value: "SAMEORIGIN"/);
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? sourceFiles(full) : /\.(ts|tsx)$/.test(name) ? [full] : [];
  });
}

test("the server key never appears in browser code", () => {
  const browserFiles = sourceFiles(path.join(ROOT, "src")).filter((file) => /^\s*["']use client["']/.test(readFileSync(file, "utf8")));
  assert.ok(browserFiles.length > 0);
  const leaking = browserFiles.filter((file) => readFileSync(file, "utf8").includes("GOOGLE_MAPS_API_KEY"));
  assert.deepEqual(leaking, []);
  const loader = read("src/lib/google-maps-browser.ts");
  assert.match(loader, /process\.env\.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY/);
  assert.doesNotMatch(loader, /process\.env\.GOOGLE_MAPS_API_KEY/);
});

test("only the Negocio card loads the map: the address search shows it in its separate-point mode, sign-up never", () => {
  const importers = sourceFiles(path.join(ROOT, "src"))
    .filter((file) => /from "@\/components\/shared\/MapPointPicker"|from "@\/lib\/google-maps-browser"/.test(readFileSync(file, "utf8")))
    .map((file) => path.relative(ROOT, file))
    .sort();
  assert.deepEqual(importers, ["src/components/shared/AddressSearch.tsx", "src/components/shared/MapPointPicker.tsx"]);
  assert.match(read("src/components/shared/AddressSearch.tsx"), /if \(separatePoint\) \{[\s\S]*<MapPointPicker/);
  assert.doesNotMatch(read("src/components/marketing/OnboardingModal.tsx"), /separatePoint|MapPointPicker/);
});
