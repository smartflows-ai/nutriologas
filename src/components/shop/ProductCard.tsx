"use client";
// src/components/shop/ProductCard.tsx
import Image from "next/image";
import Link from "next/link";
import { Star, ShoppingCart, Calendar, Clock } from "lucide-react";
import { useCartStore } from "@/store/cart";
import { localeFor, fill } from "@/lib/utils";
import { priceViewFor, isPurchasable, type PriceMode } from "@/lib/price-display";
import { isBookable } from "@/lib/bookable";
import { needsStaff } from "@/lib/item-handoff";
import { notify } from "@/components/ui/feedback/notify";
import { useTranslation } from "@/i18n";
import { formatDuration } from "@/lib/duration-units";

interface Product {
  id: string;
  name: string;
  slug: string;
  price: number;
  priceMode?: PriceMode | null;
  images: string[];
  avgRating?: number | null;
  reviewCount?: number;
  stock: number;
  itemType?: "PHYSICAL" | "SERVICE" | "PACKAGE" | "SUBSCRIPTION";
  durationMinutes?: number | null;
  requiresBooking?: boolean;
  botHandling?: string | null;
}

export default function ProductCard({ product, bookingEnabled }: { product: Product; bookingEnabled: boolean }) {
  const { t, lang } = useTranslation();
  const locale = localeFor(lang);
  const addItem = useCartStore((s) => s.addItem);
  const price = priceViewFor(product, t.price, locale);
  // A price that is not final is never added to the cart: the card links to the page, which has the right button.
  const canBuy = isPurchasable(product);
  // An item a person handles is neither booked nor bought from the card: its page offers the WhatsApp question.
  const isBooking = isBookable({ requiresBooking: product.requiresBooking ?? false }, { isBookingEnabled: bookingEnabled }) && !needsStaff(product);

  const handleAdd = (e: React.MouseEvent) => {
    e.preventDefault();
    addItem({ id: product.id, name: product.name, price: product.price, image: product.images[0], slug: product.slug });
    notify.success(fill(t.productUi.addedToCart, { name: product.name }));
  };

  const handleBooking = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    window.location.href = `/agendar/${product.slug}`;
  };

  return (
    <Link href={isBooking ? `/agendar/${product.slug}` : `/producto/${product.slug}`} className="group relative bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 hover:border-primary/40 transition-colors flex flex-col overflow-hidden">
      {/* Image */}
      <div className="relative aspect-[4/5] bg-gray-50/50 dark:bg-gray-800/50 overflow-hidden w-full rounded-t-xl">
        {product.images[0] ? (
          <Image src={product.images[0]} alt={product.name} fill className="object-cover transition-transform duration-700 ease-[cubic-bezier(0.25,1,0.5,1)]" />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-gray-400 text-sm">{t.productUi.noImage}</div>
        )}

        {isBooking && (
          <div className="absolute top-3 left-3 z-10">
            <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-white/90 dark:bg-gray-900/90 text-gray-700 dark:text-gray-200 flex items-center gap-1">
              <Clock size={12} />{" "}
              {product.durationMinutes ? formatDuration(product.durationMinutes, t.productUi.durationUnits) : t.productUi.service}
            </span>
          </div>
        )}

        {/* Subtle gradient to frame the image and button */}
        <div className="absolute inset-0 bg-black/10 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />

        {/* Hover CTA overlay (desktop) */}
        <div className="absolute inset-x-0 bottom-0 p-4 opacity-0 group-hover:opacity-100 transition-all duration-300 ease-out left-0 right-0 hidden md:block z-10">
          {isBooking ? (
            <button
              onClick={handleBooking}
              className="w-full bg-primary hover:opacity-90 text-[color:var(--on-primary)] font-semibold py-3.5 rounded-xl hover:brightness-110 transition-all text-sm flex items-center justify-center gap-2"
            >
              <Calendar size={18} />
              {t.productUi.bookAppointment} {product.durationMinutes ? `(${product.durationMinutes}m)` : ""}
            </button>
          ) : canBuy ? (
            <button
              onClick={handleAdd}
              disabled={product.stock === 0}
              className="w-full bg-primary text-[color:var(--on-primary)] font-semibold py-3.5 rounded-xl hover:brightness-110 transition-all text-sm flex items-center justify-center gap-2"
            >
              <ShoppingCart size={18} />
              {product.stock === 0 ? t.productUi.soldOut : t.productUi.addToCart}
            </button>
          ) : null}
        </div>
      </div>

      {/* Info */}
      <div className="p-4 sm:p-5 flex flex-col flex-1">
        <div className="flex items-start justify-between gap-3 mb-2">
          <h3 className="min-w-0 flex-1 break-words font-semibold text-gray-900 dark:text-white text-base sm:text-lg leading-snug line-clamp-2 group-hover:text-primary transition-colors">{product.name}</h3>
          <span className={`font-semibold text-gray-900 dark:text-white ${price.kind === "onRequest" ? "text-sm text-right max-w-[45%]" : "shrink-0 text-base sm:text-lg whitespace-nowrap"}`}>{price.text}</span>
        </div>

        {/* Rating */}
        {product.avgRating && (
          <div className="flex items-center gap-1.5 mt-auto pt-2">
            <div className="flex items-center">
              <Star size={14} className="fill-yellow-400 text-yellow-400" />
            </div>
            <span className="text-sm text-gray-500 dark:text-gray-400 font-medium">{product.avgRating.toFixed(1)}</span>
            <span className="text-xs text-gray-400 dark:text-gray-500">{fill(t.productUi.reviewsCount, { count: product.reviewCount ?? 0 })}</span>
          </div>
        )}

        {/* Mobile CTA (small screens only) */}
        <div className="mt-4 md:hidden">
          {isBooking ? (
            <button
              onClick={handleBooking}
              className="w-full bg-primary text-[color:var(--on-primary)] hover:brightness-110 font-semibold py-2.5 px-4 rounded-xl transition-all text-sm flex items-center justify-center gap-2"
            >
              <Calendar size={16} />
              {t.productUi.bookShort}
            </button>
          ) : canBuy ? (
            <button
              onClick={handleAdd}
              disabled={product.stock === 0}
              className="w-full bg-primary text-[color:var(--on-primary)] hover:brightness-110 font-semibold py-2.5 px-4 rounded-xl transition-all text-sm flex items-center justify-center gap-2"
            >
              <ShoppingCart size={16} />
              {product.stock === 0 ? t.productUi.soldOut : t.productUi.addShort}
            </button>
          ) : null}
        </div>
      </div>
    </Link>
  );
}
