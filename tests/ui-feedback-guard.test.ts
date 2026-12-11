// tests/ui-feedback-guard.test.ts
// One way to ask before an action and to report its result (plan .claude/plans/confirmaciones-ui.plan.md).
// Only the shared pieces in src/components/ui/feedback/ may draw a dark overlay, open a dialog, talk to the toast
// library or pick a layer. Screens that still do it by hand are listed below with the group that migrates them;
// each group removes its lines, and the last PR (G) empties the lists. A listed file that no longer needs its
// entry fails too, so the lists only shrink.
// Reads the source (no database). Run with: npx tsx --test tests/ui-feedback-guard.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const ROOT = path.join(__dirname, "..");
const PIECES = "src/components/ui/feedback/";

function sourceFiles(dir: string): string[] {
  return readdirSync(path.join(ROOT, dir)).flatMap((name) => {
    const rel = `${dir}/${name}`;
    if (statSync(path.join(ROOT, rel)).isDirectory()) return sourceFiles(rel);
    return /\.(ts|tsx)$/.test(name) ? [rel] : [];
  });
}

const FILES = sourceFiles("src").map((rel) => ({ rel, code: readFileSync(path.join(ROOT, rel), "utf8") }));

// Files that may keep a pattern until their group migrates them. Value = who removes the entry.
type Allow = Record<string, string>;

function offenders(pattern: RegExp, owners: Set<string>, allow: Allow) {
  const found = FILES.filter(({ rel, code }) => !owners.has(rel) && pattern.test(code)).map(({ rel }) => rel);
  const unexpected = found.filter((rel) => !(rel in allow));
  const stale = Object.keys(allow).filter((rel) => !found.includes(rel));
  return { unexpected, stale };
}

function check(name: string, pattern: RegExp, owners: string[], allow: Allow) {
  test(name, () => {
    const { unexpected, stale } = offenders(pattern, new Set(owners), allow);
    assert.deepEqual(unexpected, [], "use the shared piece in src/components/ui/feedback/ instead");
    assert.deepEqual(stale, [], "this file no longer needs its entry: remove it from the list");
  });
}

const OUT_OF_SCOPE = "not a question or a notice (drawer, side panel, viewer, gate or marketing site)";

// 1. The dark overlay.
check("only Dialog draws a full-screen overlay", /fixed inset-0/, [`${PIECES}Dialog.tsx`], {
  "src/app/admin/citas/page.tsx": "group A",
  "src/components/crm/CalendarView.tsx": "group A",
  "src/components/admin/VisitNoteDialog.tsx": "group A",
  "src/app/admin/whatsapp/page.tsx": "group B",
  "src/app/admin/apps/page.tsx": "group B",
  "src/app/admin/apps/WhatsAppConnectModal.tsx": "group B",
  "src/app/admin/social-campaign/page.tsx": "group D",
  "src/app/admin/pedidos/[id]/OrderStatusSelect.tsx": "group E",
  "src/components/admin/team/TempPasswordDialog.tsx": "group E",
  "src/components/admin/CreditsDrawer.tsx": OUT_OF_SCOPE,
  "src/components/admin/AdminSidebar.tsx": OUT_OF_SCOPE,
  "src/components/admin/FormPanel.tsx": OUT_OF_SCOPE,
  "src/components/admin/ImageCropperModal.tsx": OUT_OF_SCOPE,
  "src/components/admin/TrialBanner.tsx": OUT_OF_SCOPE,
  "src/components/admin/TrialExpiredGate.tsx": OUT_OF_SCOPE,
  "src/components/admin/whatsapp/media/MediaImage.tsx": OUT_OF_SCOPE,
  "src/components/marketing/DemoModal.tsx": OUT_OF_SCOPE,
  "src/components/marketing/OnboardingModal.tsx": OUT_OF_SCOPE,
  "src/components/marketing/SignInModal.tsx": OUT_OF_SCOPE,
});

// 2. A dialog role written by hand.
check("only Dialog declares a dialog role", /role=["'](alert)?dialog["']/, [`${PIECES}Dialog.tsx`], {
  "src/app/admin/citas/page.tsx": "group A",
  "src/app/admin/whatsapp/page.tsx": "group B",
  "src/app/admin/apps/WhatsAppConnectModal.tsx": "group B",
  "src/app/admin/social-campaign/page.tsx": "group D",
  "src/components/admin/team/TempPasswordDialog.tsx": "group E",
  "src/components/admin/FormPanel.tsx": OUT_OF_SCOPE,
  "src/components/admin/whatsapp/media/MediaImage.tsx": OUT_OF_SCOPE,
});

// 3. The toast library: notify is the only door.
check("only notify and FeedbackToaster import the toast library", /from ["']sonner["']/, [`${PIECES}notify.tsx`, `${PIECES}FeedbackToaster.tsx`], {
  "src/app/admin/citas/page.tsx": "group A",
  "src/components/crm/CalendarView.tsx": "group A",
  "src/components/admin/VisitNoteDialog.tsx": "group A",
  "src/app/admin/whatsapp/page.tsx": "group B",
  "src/components/admin/CreditsDrawer.tsx": "group E",
  "src/components/chat/ChatAssistant.tsx": "group E",
});

// 4. The old hand-made toast.
check("nobody imports the old hand-made toast", /from ["']@\/hooks\/useToast["']/, [], {
  "src/app/admin/whatsapp/page.tsx": "group B",
  "src/app/admin/apps/page.tsx": "group B",
  "src/app/admin/apps/WhatsAppConnectModal.tsx": "group B",
  "src/components/admin/team/TeamManager.tsx": "group E",
  "src/components/admin/team/useTeam.ts": "group E",
  "src/components/admin/team/StaffWhatsappField.tsx": "group E",
  "src/components/shop/AddToCartButton.tsx": "group F",
  "src/components/shop/ProductCard.tsx": "group F",
  "src/components/shop/ReviewForm.tsx": "group F",
});

// 5. A notice fed with a raw server message or a fixed text (white label, i18n).
check(
  "a notice never shows a raw server message or a text written in the code",
  /\b(toast|notify\.\w+)\(\s*(["'`]|[^)\n]*(\.error\s*\|\||\.message\b))/,
  [],
  { "src/app/admin/apps/WhatsAppConnectModal.tsx": "group B" }
);

// 6. Browser pop-ups.
check("no browser alert, confirm or prompt", /window\.(alert|confirm|prompt)\(|(^|[^\w.])(alert|prompt)\(/m, [], {});

// 7. Layers come from the scale in layers.ts (z-50 for side panels, z-[60] dialogs, z-[70] notices).
check("arbitrary layers stay on the scale", /z-\[(?!(60|70)\])[^\]]+\]/, [], {
  "src/components/admin/CreditsDrawer.tsx": OUT_OF_SCOPE,
  "src/components/admin/TrialBanner.tsx": OUT_OF_SCOPE,
  "src/components/admin/TrialExpiredGate.tsx": OUT_OF_SCOPE,
  "src/components/marketing/DemoModal.tsx": OUT_OF_SCOPE,
  "src/components/marketing/OnboardingModal.tsx": OUT_OF_SCOPE,
  "src/components/marketing/SignInModal.tsx": OUT_OF_SCOPE,
});

// The pieces themselves: theme tokens only, the base font on what they portal, and ConfirmModal is a thin wrapper.
test("the shared pieces use no fixed color and no emoji", () => {
  const pieces = FILES.filter(({ rel }) => rel.startsWith(PIECES));
  assert.ok(pieces.length >= 8, "the pieces exist");
  for (const { rel, code } of pieces) {
    assert.doesNotMatch(code, /#[0-9a-fA-F]{3,8}\b/, `${rel}: hex color`);
    assert.doesNotMatch(code, /\b(bg|text|border|ring)-(red|green|amber|emerald|yellow|blue|rose|orange|lime|teal)-\d{2,3}\b/, `${rel}: palette color`);
    assert.doesNotMatch(code, /(?<!dark:)\btext-white\b/, `${rel}: text-white on a fill (use the on-color token)`);
    assert.doesNotMatch(code, new RegExp("\\p{Extended_Pictographic}", "u"), `${rel}: emoji`);
  }
});

test("Dialog and the toast portal into the page with the business font", () => {
  for (const rel of [`${PIECES}Dialog.tsx`, `${PIECES}FeedbackToast.tsx`]) {
    const code = FILES.find((f) => f.rel === rel)?.code ?? "";
    assert.match(code, /fontFamily: "var\(--font-family-base\), system-ui, sans-serif"/, rel);
  }
  const dialog = FILES.find((f) => f.rel === `${PIECES}Dialog.tsx`)?.code ?? "";
  assert.match(dialog, /createPortal\(/);
  assert.match(dialog, /useId\(\)/);
});

test("ConfirmModal is a wrapper over ConfirmDialog with the same props", () => {
  const code = FILES.find((f) => f.rel === "src/components/shared/ConfirmModal.tsx")?.code ?? "";
  assert.match(code, /from "@\/components\/ui\/feedback\/ConfirmDialog"/);
  assert.match(code, /title: string;[\s\S]*message: string;[\s\S]*confirmLabel: string;[\s\S]*onConfirm: \(\) => void;[\s\S]*onCancel: \(\) => void;[\s\S]*variant\?: "danger" \| "primary";[\s\S]*isBusy\?: boolean;/);
});

test("the root layout mounts the themed toaster, not the library's default one", () => {
  const layout = FILES.find((f) => f.rel === "src/app/layout.tsx")?.code ?? "";
  assert.match(layout, /<FeedbackToaster \/>/);
  assert.doesNotMatch(layout, /richColors/);
});

test("the store's floating WhatsApp button lifts the notices above it (D9)", () => {
  const button = FILES.find((f) => f.rel === "src/components/shop/WhatsAppButton.tsx")?.code ?? "";
  assert.match(button, /data-floating-action/);
  const css = readFileSync(path.join(ROOT, "src/app/globals.css"), "utf8");
  assert.match(css, /:has\(\[data-floating-action\]\)[\s\S]*--feedback-toast-bottom/);
  assert.match(css, /--feedback-danger:[\s\S]*--feedback-warning:/);
  assert.match(css, /\.dark\s*\{[\s\S]*--feedback-danger:/);
});
