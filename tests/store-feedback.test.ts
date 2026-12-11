// tests/store-feedback.test.ts
// Public store part of plan .claude/plans/confirmaciones-ui.plan.md (group F).
// Removing a cart item is immediate with Undo for 5 s (D8); emptying the cart asks first; the trash button is
// labelled and finger-sized; a customer never sees a raw server or payment-gateway text. The payment flow itself
// (amounts, tokens, gateway calls) is not part of this change. Run with: npx tsx --test tests/store-feedback.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { restoreCartItem } from "../src/components/shop/cart-undo";
import { es } from "../src/i18n/es";
import { en } from "../src/i18n/en";

const ROOT = path.join(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

const CART = read("src/app/(public)/carrito/page.tsx");
const CHECKOUT = read("src/app/(public)/checkout/page.tsx");
const ADD_BUTTON = read("src/components/shop/AddToCartButton.tsx");
const CARD = read("src/components/shop/ProductCard.tsx");
const REVIEW = read("src/components/shop/ReviewForm.tsx");
const MY_VISITS = read("src/components/shop/CustomerAppointmentsList.tsx");
const BOOKING = read("src/components/shop/BookingFlow.tsx");
const CARD_PAY = read("src/components/shop/ConektaCheckout.tsx");

const item = (id: string, quantity = 1) => ({ id, name: `Item ${id}`, price: 10, quantity, slug: id });

test("undo puts the removed item back where it was, with its quantity", () => {
  const before = [item("a"), item("b", 3), item("c")];
  const after = before.filter((i) => i.id !== "b");
  assert.deepEqual(restoreCartItem(after, before[1], 1), before);
});

test("undo puts it at the end when the cart got shorter meanwhile, and never twice", () => {
  assert.deepEqual(restoreCartItem([], item("b", 2), 4), [item("b", 2)]);
  const cart = [item("a"), item("b", 2)];
  assert.equal(restoreCartItem(cart, item("b", 5), 0), cart, "already back: same list, unchanged");
});

test("undo does not mutate the cart it receives", () => {
  const after = Object.freeze([item("a")]) as unknown as ReturnType<typeof item>[];
  assert.doesNotThrow(() => restoreCartItem(after, item("b"), 0));
});

test("cart: removing is immediate with notify.undo, also when the quantity reaches zero", () => {
  assert.match(CART, /notify\.undo\(/);
  assert.match(CART, /cartItemRemoved/);
  assert.match(CART, /item\.quantity <= 1 \? removeWithUndo\(item, index\)/);
});

test("cart: the trash button is labelled with the item and finger-sized, with no fixed red", () => {
  assert.match(CART, /aria-label=\{fill\(t\.feedback\.removeFromCartLabel, \{ name: item\.name \}\)\}/);
  assert.match(CART, /min-w-11 min-h-11/);
  assert.doesNotMatch(CART, /text-red-\d/);
});

test("cart: emptying it asks first in the danger tone", () => {
  const ask = CART.slice(CART.indexOf("askFirst({"), CART.indexOf("askFirst({") + 500);
  assert.match(ask, /clearCartTitle/);
  assert.match(ask, /clearCartAction/);
  assert.match(ask, /tone: "danger"/);
  assert.doesNotMatch(CART, /onClick=\{clearCart\}/);
});

test("adding to the cart reports through notify, and the product page button text comes from i18n", () => {
  for (const code of [ADD_BUTTON, CARD]) {
    assert.doesNotMatch(code, /@\/hooks\/useToast/);
    assert.match(code, /notify\.success\(fill\(t\.productUi\.addedToCart/);
  }
  assert.doesNotMatch(ADD_BUTTON, />\s*Agregar al carrito\s*</);
  assert.match(ADD_BUTTON, /t\.productUi\.addToCartButton/);
});

test("review: the error shows beside the stars, translated; success is a notice", () => {
  assert.doesNotMatch(REVIEW, /@\/hooks\/useToast|translateApiError/);
  assert.match(REVIEW, /id="review-rating-error"/);
  assert.match(REVIEW, /aria-describedby=\{error \? "review-rating-error" : undefined\}/);
  assert.match(REVIEW, /feedbackErrorText\(t, /);
  assert.match(REVIEW, /notify\.success\(t\.productUi\.reviewSent\)/);
});

test("my visits: cancelling still asks, the way out says Volver, and a failure shows inside", () => {
  assert.doesNotMatch(MY_VISITS, /ConfirmModal|console\.error/);
  const ask = MY_VISITS.slice(MY_VISITS.indexOf("askFirst({"), MY_VISITS.indexOf("askFirst({") + 900);
  assert.match(ask, /cancelLabel: t\.feedback\.back/);
  assert.match(ask, /tone: "danger"/);
  assert.match(ask, /if \(!res\.ok\) throw/);
});

test("booking and payment never show a raw error text (white label: no gateway name)", () => {
  for (const code of [BOOKING, CHECKOUT]) {
    assert.doesNotMatch(code, /setError\(e\.message|e\.message \|\|/);
  }
  assert.match(BOOKING, /err instanceof TypeError \? t\.feedback\.networkError : t\.booking\.errorConfirm/);
  assert.doesNotMatch(CHECKOUT, /translateApiError/);
  assert.match(CHECKOUT, /feedbackErrorText\(t, /);
});

test("payment errors are announced and use the theme's error color", () => {
  for (const code of [CHECKOUT, CARD_PAY]) {
    assert.doesNotMatch(code, /text-red-500/);
    assert.match(code, /role="alert" className="[^"]*text-\[color:var\(--feedback-danger\)\]/);
  }
});

test("the new text exists in both languages, same as the old fixed one", () => {
  assert.equal(es.productUi.addToCartButton, "Agregar al carrito");
  assert.ok(en.productUi.addToCartButton.trim());
});

test("an unreadable answer stays an error in booking and payment (the flow does not go on with empty data)", () => {
  assert.match(CHECKOUT, /if \(!res\.ok \|\| !data\) throw data \?\? \{\};/);
  assert.match(BOOKING, /if \(!data\) throw new Error\("unreadable_response"\);/);
});
