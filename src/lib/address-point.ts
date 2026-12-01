// src/lib/address-point.ts
// Ticket #206: the address as the business's customers read it (floor, office, references) and the exact point on the
// map are two separate things. The text is what the bot, the reminders and the pages show; the point is where
// "Cómo llegar" leads. Picking a point never rewrites the text (it only fills an empty one), editing the text never
// drops the point, and removing the point keeps the text. Pure and browser-safe.
import type { BusinessLocation } from "@/lib/location";

/** What a picked suggestion brings: the place's own address, its point, and the zone and parts for the screen. */
export type PickedPlace = BusinessLocation;

type PointFields = Pick<BusinessLocation, "placeId" | "latitude" | "longitude">;

const isCoordinate = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** A point is both coordinates: what "Cómo llegar" uses as its destination. A place id alone is not one. */
export function hasMapPoint(location: BusinessLocation | null | undefined): boolean {
  return Boolean(location) && isCoordinate(location?.latitude) && isCoordinate(location?.longitude);
}

function pointOf(location: BusinessLocation | null | undefined): PointFields {
  if (!location || !hasMapPoint(location)) return {};
  return { placeId: location.placeId ?? null, latitude: location.latitude, longitude: location.longitude };
}

/**
 * A suggestion was picked: its point is kept, and its address fills the text only when the business wrote none.
 * The zone and parts travel with the pick so Negocio can propose the zone (#111); they never travel further.
 */
export function withPickedPoint(current: BusinessLocation | null, place: PickedPlace): BusinessLocation {
  const text = current?.address ?? "";
  return {
    address: text.trim() === "" ? place.address : text,
    placeId: place.placeId ?? null,
    latitude: place.latitude ?? null,
    longitude: place.longitude ?? null,
    timeZone: place.timeZone ?? null,
    city: place.city ?? null,
    region: place.region ?? null,
    countryCode: place.countryCode ?? null,
  };
}

/** The business typed its address: the point stays. Nothing is left only when there is neither text nor point. */
export function withTypedAddress(current: BusinessLocation | null, text: string): BusinessLocation | null {
  const point = pointOf(current);
  if (text.trim() === "" && !hasMapPoint(current)) return null;
  return { address: text, ...point };
}

/** Decimals kept for a moved pin: 7 places is about one centimetre, more than any door needs. */
const COORDINATE_DECIMALS = 7;
const round = (value: number) => Number(value.toFixed(COORDINATE_DECIMALS));

/**
 * The pin was dragged or the map was tapped: the new coordinates are the point and the text stays. The place id is
 * dropped because it named the place picked before, not this spot. The server detects the zone of the new
 * coordinates on save (#111), so no zone travels from here. A position off the map changes nothing.
 */
export function withMovedPoint(current: BusinessLocation | null, latitude: number, longitude: number): BusinessLocation | null {
  const valid = isCoordinate(latitude) && isCoordinate(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
  if (!valid) return current;
  return { address: current?.address ?? "", placeId: null, latitude: round(latitude), longitude: round(longitude) };
}

/** The point is removed; the text the business wrote stays. */
export function withoutPoint(current: BusinessLocation | null): BusinessLocation | null {
  if (!current || current.address.trim() === "") return null;
  return { address: current.address };
}

/** Negocio warns, without blocking, when a physical place has an address but no point to lead customers to. */
export function needsMapPoint(input: {
  readonly hasPhysicalLocation: boolean;
  readonly location: BusinessLocation | null;
}): boolean {
  return input.hasPhysicalLocation && (input.location?.address.trim() ?? "") !== "" && !hasMapPoint(input.location);
}

/** "Ver en el mapa": the saved point itself, so the business can check it is its door. Null without a point. */
export function mapPointUrl(location: BusinessLocation | null): string | null {
  if (!location || !hasMapPoint(location)) return null;
  const params = new URLSearchParams({ api: "1", query: `${location.latitude},${location.longitude}` });
  if (location.placeId) params.set("query_place_id", location.placeId);
  return `https://www.google.com/maps/search/?${params.toString()}`;
}
