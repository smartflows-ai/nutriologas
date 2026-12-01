"use client";
// src/components/shared/MapPointPicker.tsx
// Ticket #206: the saved point on a map inside Negocio, to check it is the business's door and move it there. The pin
// is dragged, or the map is tapped (not everyone can drag). On a phone the page keeps scrolling with one finger
// (cooperative gestures). With no browser key, or when the map fails or the key is refused, nothing is shown: the
// address search above keeps working.
// The classic draggable Marker is used on purpose (30-nov): Google deprecated it in February 2024 but has not scheduled
// its removal (12 months notice promised), and the newer AdvancedMarkerElement needs a Map ID, one more setting in
// Google Cloud for every deployment.
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "@/i18n";
import {
  hasBrowserMapsKey,
  loadGoogleMaps,
  onMapsAuthFailure,
  type MapInstance,
  type MarkerInstance,
} from "@/lib/google-maps-browser";

/** Close enough to tell one door from the next one on the street. */
const ZOOM = 17;

interface Props {
  readonly latitude: number;
  readonly longitude: number;
  /** The new spot, from a drag or a tap. */
  readonly onMove: (latitude: number, longitude: number) => void;
}

export default function MapPointPicker({ latitude, longitude, onMove }: Props) {
  const { t } = useTranslation();
  const tx = t.locationUi;
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapInstance | null>(null);
  const marker = useRef<MarkerInstance | null>(null);
  // The latest callback, so the listeners set once on the map never call an old one.
  const moveRef = useRef(onMove);
  moveRef.current = onMove;
  const [failed, setFailed] = useState(false);

  // Draw the map once. The first position comes from the props of that moment; later changes move the pin below.
  useEffect(() => {
    if (!hasBrowserMapsKey()) return;
    let cancelled = false;
    const listeners: { remove(): void }[] = [];
    const stopAuthWatch = onMapsAuthFailure(() => setFailed(true));
    loadGoogleMaps()
      .then((api) => {
        if (cancelled || !box.current) return;
        const center = { lat: latitude, lng: longitude };
        const drawn = new api.Map(box.current, {
          center,
          zoom: ZOOM,
          gestureHandling: "cooperative",
          disableDefaultUI: true,
          zoomControl: true,
          clickableIcons: false,
          keyboardShortcuts: true,
        });
        const pin = new api.Marker({ map: drawn, position: center, draggable: true, title: tx.mapPointPinTitle });
        listeners.push(
          pin.addListener("dragend", () => {
            const position = pin.getPosition();
            if (position) moveRef.current(position.lat(), position.lng());
          }),
          drawn.addListener("click", (event) => {
            if (!event.latLng) return;
            pin.setPosition({ lat: event.latLng.lat(), lng: event.latLng.lng() });
            moveRef.current(event.latLng.lat(), event.latLng.lng());
          })
        );
        map.current = drawn;
        marker.current = pin;
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      stopAuthWatch();
      listeners.forEach((listener) => listener.remove());
      marker.current?.setMap(null);
      marker.current = null;
      map.current = null;
    };
    // The map is drawn once per mount; position changes are handled by the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A point picked in the search, or moved here, puts the pin there and centers the map on it.
  useEffect(() => {
    const position = { lat: latitude, lng: longitude };
    marker.current?.setPosition(position);
    map.current?.panTo(position);
  }, [latitude, longitude]);

  if (!hasBrowserMapsKey() || failed) return null;
  return (
    <div className="space-y-1.5">
      <p className="text-xs text-gray-600 dark:text-gray-300">{tx.mapPointMapHint}</p>
      <div
        ref={box}
        role="region"
        aria-label={tx.mapPointMapLabel}
        className="h-64 sm:h-72 w-full overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-100 dark:bg-gray-800"
      />
    </div>
  );
}
