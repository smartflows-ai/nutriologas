"use client";
// src/app/(public)/carrito/page.tsx
import { useCartStore, type CartItem } from "@/store/cart";
import { fill, formatPrice, localeFor } from "@/lib/utils";
import { Trash2, Plus, Minus, ShoppingBag } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useTranslation } from "@/i18n";
import { notify } from "@/components/ui/feedback/notify";
import { useConfirm } from "@/components/ui/feedback/useConfirm";
import { restoreCartItem } from "@/components/shop/cart-undo";

export default function CarritoPage() {
  const { items, removeItem, updateQuantity, total, clearCart } = useCartStore();
  const { status } = useSession();
  const router = useRouter();
  const { t, lang } = useTranslation();
  const locale = localeFor(lang);
  // Named askFirst: a bare confirm( reads as the browser box (tests/no-native-dialogs-guard.test.ts).
  const { confirm: askFirst, confirmDialog } = useConfirm();

  // D8: removing one item is immediate and easy to undo for a few seconds; it goes back where it was.
  const removeWithUndo = (item: CartItem, index: number) => {
    removeItem(item.id);
    notify.undo(fill(t.feedback.cartItemRemoved, { name: item.name }), {
      label: t.feedback.undo,
      onClick: () => useCartStore.setState((s) => ({ items: restoreCartItem(s.items, item, index) })),
    });
  };

  // Emptying the whole cart cannot be undone in one step: it asks first.
  const askClearCart = async () => {
    const confirmed = await askFirst({
      title: t.feedback.clearCartTitle,
      description: t.feedback.clearCartMessage,
      confirmLabel: t.feedback.clearCartAction,
      tone: "danger",
    });
    if (confirmed) clearCart();
  };

  const handleCheckout = () => {
    if (status === "authenticated") {
      router.push("/checkout");
    } else {
      router.push("/login?callbackUrl=/checkout");
    }
  };

  if (items.length === 0) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center">
        <ShoppingBag size={64} className="mx-auto text-gray-300 mb-4" />
        <h1 className="text-2xl font-semibold text-gray-700 dark:text-gray-200 mb-2">{t.storefront.cart.emptyTitle}</h1>
        <p className="text-gray-500 mb-8">{t.storefront.cart.emptyDesc}</p>
        <Link href="/productos" className="btn-primary">{t.storefront.cart.viewProducts}</Link>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-10">
      <h1 className="text-3xl font-semibold text-gray-900 dark:text-white mb-8">{t.storefront.cart.title}</h1>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Items */}
        <div className="lg:col-span-2 space-y-4">
          {items.map((item, index) => (
            <div key={item.id} className="card flex gap-4 p-4">
              <div className="w-20 h-20 bg-gray-100 rounded-lg overflow-hidden flex-shrink-0">
                {item.image ? <Image src={item.image} alt={item.name} width={80} height={80} className="object-cover w-full h-full" /> : null}
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-gray-900 dark:text-white truncate">{item.name}</p>
                <p className="text-primary font-semibold">{formatPrice(item.price, locale)}</p>
                <div className="flex items-center gap-3 mt-2">
                  <button
                    type="button"
                    onClick={() => (item.quantity <= 1 ? removeWithUndo(item, index) : updateQuantity(item.id, item.quantity - 1))}
                    aria-label={fill(t.feedback.decreaseQuantityLabel, { name: item.name })}
                    className="w-7 h-7 rounded-full border border-gray-300 flex items-center justify-center hover:bg-gray-100"
                  >
                    <Minus size={14} aria-hidden="true" />
                  </button>
                  <span className="font-medium w-6 text-center">{item.quantity}</span>
                  <button
                    type="button"
                    onClick={() => updateQuantity(item.id, item.quantity + 1)}
                    aria-label={fill(t.feedback.increaseQuantityLabel, { name: item.name })}
                    className="w-7 h-7 rounded-full border border-gray-300 flex items-center justify-center hover:bg-gray-100"
                  >
                    <Plus size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
              <div className="flex flex-col items-end justify-between">
                <p className="font-semibold text-gray-900 dark:text-white">{formatPrice(item.price * item.quantity, locale)}</p>
                <button
                  type="button"
                  onClick={() => removeWithUndo(item, index)}
                  aria-label={fill(t.feedback.removeFromCartLabel, { name: item.name })}
                  className="min-w-11 min-h-11 -mr-2 -mb-2 inline-flex items-center justify-center rounded-lg text-gray-400 hover:text-[color:var(--feedback-danger)] hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                >
                  <Trash2 size={18} aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
          <button type="button" onClick={() => void askClearCart()} className="text-sm text-gray-400 hover:text-[color:var(--feedback-danger)] transition-colors min-h-11">{t.storefront.cart.clearCart}</button>
        </div>

        {/* Resumen */}
        <div className="card h-fit sticky top-24">
          <h2 className="font-semibold text-lg text-gray-900 dark:text-white mb-4">{t.storefront.cart.summary}</h2>
          <div className="space-y-2 text-sm mb-4">
            <div className="flex justify-between text-gray-600 dark:text-gray-400">
              <span>{t.storefront.cart.subtotal} ({items.reduce((s, i) => s + i.quantity, 0)} {t.storefront.cart.items})</span>
              <span>{formatPrice(total(), locale)}</span>
            </div>
            <div className="border-t pt-2 flex justify-between font-semibold text-base">
              <span>{t.storefront.cart.total}</span>
              <span className="text-primary">{formatPrice(total(), locale)}</span>
            </div>
          </div>
          <button onClick={handleCheckout} className="btn-primary block text-center w-full py-3">{t.storefront.cart.proceedToPayment}</button>
          <Link href="/productos" className="btn-ghost block text-center w-full py-2 mt-2 text-sm">{t.storefront.cart.continueShopping}</Link>
        </div>
      </div>
      {confirmDialog}
    </div>
  );
}
