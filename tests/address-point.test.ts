// tests/address-point.test.ts
// Ticket #206: a business keeps its address as its customers read it (floor, office, references) and, apart, an exact
// point on the map. Picking a point never rewrites the text (it only fills an empty one), editing the text never drops
// the point, and removing the point keeps the text. Negocio warns, without blocking, when a physical place has an
// address but no point, because "Cómo llegar" then sends the text and the map picks the place.
// Run with: npx tsx --test tests/address-point.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import {
  hasMapPoint,
  mapPointUrl,
  needsMapPoint,
  withMovedPoint,
  withPickedPoint,
  withTypedAddress,
  withoutPoint,
} from "../src/lib/address-point";

const OWN_TEXT = "Av. Ejemplo 100, piso 3, consultorio 12, Col. Centro";
const picked = {
  address: "Torre Ejemplo, Av. Ejemplo 100, Centro, Ciudad, País",
  placeId: "place-abc",
  latitude: 19.5,
  longitude: -99.25,
  timeZone: "America/Monterrey",
  city: "Ciudad",
  region: "Estado",
  countryCode: "MX",
};
const point = { placeId: "place-abc", latitude: 19.5, longitude: -99.25 };

test("text and point: picking a point keeps the text the business wrote", () => {
  const next = withPickedPoint({ address: OWN_TEXT }, picked);
  assert.equal(next.address, OWN_TEXT);
  assert.equal(next.placeId, "place-abc");
  assert.equal(next.latitude, 19.5);
  assert.equal(next.longitude, -99.25);
});

test("empty text: picking a point fills the text with the place's address", () => {
  assert.equal(withPickedPoint(null, picked).address, picked.address);
  assert.equal(withPickedPoint({ address: "   " }, picked).address, picked.address);
});

test("picking a point carries the place's time zone and parts, so Negocio can propose the zone (#111)", () => {
  const next = withPickedPoint({ address: OWN_TEXT }, picked);
  assert.equal(next.timeZone, "America/Monterrey");
  assert.equal(next.countryCode, "MX");
});

test("picking another point replaces the old one and still keeps the text", () => {
  const first = withPickedPoint({ address: OWN_TEXT }, picked);
  const next = withPickedPoint(first, { ...picked, placeId: "place-xyz", latitude: 20, longitude: -100 });
  assert.equal(next.address, OWN_TEXT);
  assert.deepEqual([next.placeId, next.latitude, next.longitude], ["place-xyz", 20, -100]);
});

test("only point: editing the text keeps the point", () => {
  const next = withTypedAddress({ address: picked.address, ...point }, OWN_TEXT);
  assert.deepEqual(next, { address: OWN_TEXT, ...point });
});

test("editing the text does not propose a time zone again (no zone or parts on a keystroke)", () => {
  const withZone = withPickedPoint({ address: "" }, picked);
  const next = withTypedAddress(withZone, OWN_TEXT);
  assert.equal(next?.timeZone, undefined);
  assert.equal(next?.city, undefined);
  assert.equal(next?.countryCode, undefined);
});

test("only text: typing with no point gives an address with no point", () => {
  assert.deepEqual(withTypedAddress(null, OWN_TEXT), { address: OWN_TEXT });
});

test("empty text: clearing the text with no point leaves no location; with a point the point stays", () => {
  assert.equal(withTypedAddress({ address: OWN_TEXT }, ""), null);
  assert.equal(withTypedAddress(null, "   "), null);
  assert.deepEqual(withTypedAddress({ address: OWN_TEXT, ...point }, ""), { address: "", ...point });
});

test("removing the point keeps the text and drops placeId, latitude and longitude", () => {
  const next = withoutPoint({ address: OWN_TEXT, ...point, timeZone: "America/Monterrey" });
  assert.deepEqual(next, { address: OWN_TEXT });
  assert.equal(hasMapPoint(next), false);
});

test("removing the point with no text leaves no location", () => {
  assert.equal(withoutPoint({ address: "", ...point }), null);
  assert.equal(withoutPoint(null), null);
});

test("a point is both coordinates; a place id alone is not a point", () => {
  assert.equal(hasMapPoint({ address: OWN_TEXT, ...point }), true);
  assert.equal(hasMapPoint({ address: OWN_TEXT, placeId: "place-abc" }), false);
  assert.equal(hasMapPoint({ address: OWN_TEXT, latitude: 19.5, longitude: null }), false);
  assert.equal(hasMapPoint({ address: OWN_TEXT, latitude: Number.NaN, longitude: -99.25 }), false);
  assert.equal(hasMapPoint(null), false);
});

test("notice: a physical place with an address and no point is warned", () => {
  assert.equal(needsMapPoint({ hasPhysicalLocation: true, location: { address: OWN_TEXT } }), true);
});

test("notice: no warning with a point, with no address, or without a physical place", () => {
  assert.equal(needsMapPoint({ hasPhysicalLocation: true, location: { address: OWN_TEXT, ...point } }), false);
  assert.equal(needsMapPoint({ hasPhysicalLocation: true, location: null }), false);
  assert.equal(needsMapPoint({ hasPhysicalLocation: true, location: { address: "  " } }), false);
  assert.equal(needsMapPoint({ hasPhysicalLocation: false, location: { address: OWN_TEXT } }), false);
});

test("view on the map: opens the saved point (coordinates and place id); none without a point", () => {
  const url = new URL(mapPointUrl({ address: OWN_TEXT, ...point }) ?? "");
  assert.equal(url.origin + url.pathname, "https://www.google.com/maps/search/");
  assert.equal(url.searchParams.get("api"), "1");
  assert.equal(url.searchParams.get("query"), "19.5,-99.25");
  assert.equal(url.searchParams.get("query_place_id"), "place-abc");
  const noId = new URL(mapPointUrl({ address: OWN_TEXT, latitude: 19.5, longitude: -99.25 }) ?? "");
  assert.equal(noId.searchParams.has("query_place_id"), false);
  assert.equal(mapPointUrl({ address: OWN_TEXT }), null);
});

test("moving the pin keeps the text, saves the new coordinates and drops the place id (it would point elsewhere)", () => {
  const next = withMovedPoint({ address: OWN_TEXT, ...point, timeZone: "America/Monterrey" }, 19.50012345678, -99.25098765432);
  assert.deepEqual(next, { address: OWN_TEXT, placeId: null, latitude: 19.5001235, longitude: -99.2509877 });
  assert.equal(hasMapPoint(next), true);
});

test("moving the pin with no text keeps an empty text (the business still writes it)", () => {
  assert.deepEqual(withMovedPoint(null, 20, -100), { address: "", placeId: null, latitude: 20, longitude: -100 });
});

test("a position off the map is ignored: the location stays as it was", () => {
  const current = { address: OWN_TEXT, ...point };
  assert.equal(withMovedPoint(current, 91, -99), current);
  assert.equal(withMovedPoint(current, 19, -181), current);
  assert.equal(withMovedPoint(current, Number.NaN, -99), current);
});
