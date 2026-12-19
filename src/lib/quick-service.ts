// src/lib/quick-service.ts
// Creating a service from the visit form (plan importadas-mover-google v13, Part 5). The owner and the team add a
// missing service without leaving the visit: only a name, a duration and how the price is stated (fixed, "Desde" or
// after an assessment), and the modality when the business offers both. The rest of a product is fixed here, never read from the request, and completed later in Productos.
// Pure: the route (POST /api/appointments/services) does the I/O.
import { MAX_DURATION_MINUTES } from "@/lib/duration-units";
import { normalizePriceInput } from "@/lib/price-display";
import { isBookableByTeam } from "@/lib/bookable";

type Modes = "IN_PERSON" | "ONLINE" | "BOTH";
type PriceMode = "FIXED" | "FROM" | "ON_REQUEST";

export interface QuickService {
  name: string;
  durationMinutes: number;
  /** 0 for "según valoración" (the customer sees no amount). */
  price: number;
  /** Fixed, a starting price ("Desde"), or set after an assessment (owner, 19-dic: never promise a price). */
  priceMode: PriceMode;
  /** null = same as the business (Product.visitModes, the column Productos writes). */
  visitModes: Modes | null;
}

export type QuickServiceError =
  | "quick_service_name_required"
  | "quick_service_duration_required"
  | "quick_service_price_required"
  | "quick_service_starting_price_required";

export type QuickServiceResult = { ok: true; value: QuickService } | { ok: false; error: QuickServiceError };

const NAME_MIN = 2;
const NAME_MAX = 120;
const MODES: readonly Modes[] = ["IN_PERSON", "ONLINE", "BOTH"];
const PRICE_MODES: readonly PriceMode[] = ["FIXED", "FROM", "ON_REQUEST"];

/** What every quick service is: bookable, visible to customers and the WhatsApp assistant (owner, 19-dic). */
export const QUICK_SERVICE_FIXED = {
  itemType: "SERVICE",
  requiresBooking: true,
  isActive: true,
  botHandling: "AUTO",
} as const;

function nameOf(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.trim().replace(/\s+/g, " ");
  return name.length >= NAME_MIN && name.length <= NAME_MAX ? name : null;
}

function durationOf(raw: unknown): number | null {
  if (typeof raw !== "number" || !Number.isInteger(raw)) return null;
  return raw > 0 && raw <= MAX_DURATION_MINUTES ? raw : null;
}

/**
 * The price with the same rule as Productos (normalizePriceInput): fixed may be 0 (free), "Desde" needs an amount
 * above 0, "según valoración" has none. Never a pointer to another service here: the quick service is bookable itself.
 */
function priceOf(rawMode: unknown, rawPrice: unknown): { price: number; priceMode: PriceMode } | QuickServiceError {
  const priceMode = PRICE_MODES.find((m) => m === rawMode) ?? "FIXED";
  if (priceMode === "ON_REQUEST") return { price: 0, priceMode };
  const missing = priceMode === "FROM" ? "quick_service_starting_price_required" : "quick_service_price_required";
  if (typeof rawPrice !== "number") return missing;
  const rule = normalizePriceInput({ price: rawPrice, priceMode, itemType: "SERVICE" }, { partial: false });
  return rule.ok ? { price: rawPrice, priceMode } : missing;
}

/** The fields of the panel, checked. `businessModes` is Tenant.serviceModes. */
export function quickServiceInput(body: unknown, businessModes: Modes): QuickServiceResult {
  const input = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const name = nameOf(input.name);
  if (!name) return { ok: false, error: "quick_service_name_required" };
  const durationMinutes = durationOf(input.durationMinutes);
  if (durationMinutes === null) return { ok: false, error: "quick_service_duration_required" };
  const price = priceOf(input.priceMode, input.price);
  if (typeof price === "string") return { ok: false, error: price };
  const asked = MODES.find((m) => m === input.visitModes) ?? null;
  return { ok: true, value: { name, durationMinutes, ...price, visitModes: businessModes === "BOTH" ? asked : null } };
}

/** A name as people mean it: no accents, no case, single spaces. */
export function serviceNameKey(name: string): string {
  return name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim().replace(/\s+/g, " ");
}

/** The service of the business that already has this name, if any (the panel then offers to choose it). */
export function sameNameService<T extends { id: string; name: string }>(name: string, services: readonly T[]): T | null {
  const key = serviceNameKey(name);
  return services.find((s) => serviceNameKey(s.name) === key) ?? null;
}

export type NameTaken =
  | { error: "service_name_taken"; serviceId: string }
  | { error: "service_name_taken_unbookable" };

/**
 * The answer when the name is taken. The panel offers "Elegirlo" only for an item the visit form lists (the team can
 * book it); an information-only item with that name (no booking, or a duration the agenda cannot hold) gets its own
 * code with no id, so the form is never left with a choice its list does not have.
 */
export function nameTakenAnswer(
  same: { id: string; itemType: string; requiresBooking: boolean; durationMinutes: number | null },
  tenant: { isBookingEnabled: boolean },
): NameTaken {
  return isBookableByTeam(same, tenant)
    ? { error: "service_name_taken", serviceId: same.id }
    : { error: "service_name_taken_unbookable" };
}
