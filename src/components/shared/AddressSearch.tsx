"use client";
// src/components/shared/AddressSearch.tsx
// Address picker backed by Google Places (through /api/places/*). When search is unavailable it falls back
// to a plain typed address (no coordinates), so sign-up and Negocio never block.
// With `separatePoint` (ticket #206, Negocio only) the address the customers read and the point on the map are two
// fields: picking a point keeps the typed text, editing the text keeps the point (rules in src/lib/address-point.ts).
import { useEffect, useId, useRef, useState } from "react";
import { ExternalLink, MapPin, X, Loader2 } from "lucide-react";
import { useTranslation } from "@/i18n";
import { translateApiError } from "@/i18n/validation";
import type { BusinessLocation } from "@/lib/location";
import { hasMapPoint, mapPointUrl, withMovedPoint, withPickedPoint, withTypedAddress, withoutPoint } from "@/lib/address-point";
import MapPointPicker from "@/components/shared/MapPointPicker";

interface Suggestion {
  placeId: string;
  text: string;
}

interface Props {
  value: BusinessLocation | null;
  onChange: (value: BusinessLocation | null) => void;
  inputClassName?: string;
  panelClassName?: string;
  mutedClassName?: string;
  textClassName?: string;
  /** Ticket #206: the typed address and the map point are kept apart. Off by default (sign-up keeps its behavior). */
  separatePoint?: boolean;
}

const DEFAULT_INPUT =
  "w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-sm text-gray-900 dark:text-white focus:outline-none focus:border-primary";
const DEFAULT_PANEL = "border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900";

// Same limit as the search route and a saved address.
const MAX_QUERY = 300;

const newToken = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2));

export default function AddressSearch({
  value,
  onChange,
  inputClassName = DEFAULT_INPUT,
  panelClassName = DEFAULT_PANEL,
  mutedClassName = "text-gray-500 dark:text-gray-400",
  textClassName = "text-gray-900 dark:text-white",
  separatePoint = false,
}: Props) {
  const { t, lang } = useTranslation();
  const tx = t.locationUi;
  const fieldId = useId();
  // A saved typed address (no place id) starts as the input text, so it stays visible and editable. With separatePoint
  // the input only searches the point; the address has its own field.
  const [query, setQuery] = useState(!separatePoint && value && !value.placeId ? value.address : "");
  // The name of the place just picked, shown next to the point (a saved point has only its coordinates).
  const [pickedLabel, setPickedLabel] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sessionToken = useRef(newToken());

  // Debounced search for suggestions. Skipped after a real pick and when search is unavailable. With separatePoint the
  // search stays on, so another point can be picked without losing the text.
  const searchOff = unavailable || (!separatePoint && Boolean(value?.placeId));
  useEffect(() => {
    if (searchOff) return;
    const text = query.trim();
    if (text.length < 3) {
      setSuggestions([]);
      setSearched(false);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch("/api/places/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: text.slice(0, MAX_QUERY), sessionToken: sessionToken.current, lang }),
        });
        // A text the search rejects is just "no results": only a failure of the service turns the search off.
        if (res.status === 400) {
          setSuggestions([]);
          setSearched(true);
          return;
        }
        if (!res.ok) {
          setUnavailable(true);
          return;
        }
        const data = await res.json();
        setSuggestions(data.suggestions ?? []);
        setSearched(true);
      } catch {
        setUnavailable(true);
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [query, searchOff, lang]);

  const pick = async (suggestion: Suggestion) => {
    setError(null);
    setSearching(true);
    try {
      const res = await fetch("/api/places/details", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ placeId: suggestion.placeId, sessionToken: sessionToken.current, lang }),
      });
      const data = await res.json().catch(() => ({}));
      // With separatePoint the text is its own field, so a failed pick only speaks about the map.
      const fallback = separatePoint ? tx.mapPointUnavailable : tx.unavailableHint;
      if (!res.ok) throw new Error(translateApiError(t, data.error) || fallback);
      const place: BusinessLocation = {
        address: data.address,
        placeId: data.placeId,
        latitude: data.latitude,
        longitude: data.longitude,
        timeZone: typeof data.timeZone === "string" ? data.timeZone : null,
        city: typeof data.city === "string" ? data.city : null,
        region: typeof data.region === "string" ? data.region : null,
        countryCode: typeof data.countryCode === "string" ? data.countryCode : null,
      };
      if (separatePoint) {
        onChange(withPickedPoint(value, place));
        setPickedLabel(typeof data.address === "string" ? data.address : null);
      } else {
        onChange(place);
      }
      setQuery("");
      setSuggestions([]);
      setSearched(false);
      sessionToken.current = newToken();
    } catch (err: any) {
      setError(err.message || (separatePoint ? tx.mapPointUnavailable : tx.unavailableHint));
    } finally {
      setSearching(false);
    }
  };

  const suggestionList =
    !unavailable && suggestions.length > 0 ? (
      <ul className={`absolute z-20 left-0 right-0 mt-1 rounded-xl overflow-hidden ${panelClassName}`}>
        {suggestions.map((s) => (
          <li key={s.placeId}>
            <button
              type="button"
              onClick={() => pick(s)}
              className={`w-full flex items-start gap-2 px-3 py-2 text-left text-sm hover:opacity-80 ${textClassName}`}
            >
              <MapPin size={16} className={`mt-0.5 shrink-0 ${mutedClassName}`} />
              <span className="break-words">{s.text}</span>
            </button>
          </li>
        ))}
      </ul>
    ) : null;
  const noResults =
    !unavailable && searched && !searching && suggestions.length === 0 ? <p className={`text-xs ${mutedClassName}`}>{tx.noResults}</p> : null;

  if (separatePoint) {
    const textId = `${fieldId}-text`;
    const pointId = `${fieldId}-point`;
    const viewUrl = mapPointUrl(value);
    return (
      <div className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor={textId} className={`block text-sm font-medium ${textClassName}`}>
            {tx.addressTextLabel}
          </label>
          <p id={`${textId}-hint`} className={`text-xs ${mutedClassName}`}>
            {tx.addressTextHint}
          </p>
          <input
            id={textId}
            type="text"
            value={value?.address ?? ""}
            maxLength={MAX_QUERY}
            aria-describedby={`${textId}-hint`}
            onChange={(e) => onChange(withTypedAddress(value, e.target.value))}
            placeholder={tx.addressTextPlaceholder}
            className={inputClassName}
          />
        </div>

        <div className="relative space-y-1.5">
          <label htmlFor={pointId} className={`block text-sm font-medium ${textClassName}`}>
            {tx.mapPointLabel}
          </label>
          <p id={`${pointId}-hint`} className={`text-xs ${mutedClassName}`}>
            {tx.mapPointHint}
          </p>
          {hasMapPoint(value) && (
            <div className={`flex flex-wrap items-start gap-x-3 gap-y-1 rounded-xl px-3 py-2 ${panelClassName}`}>
              <MapPin size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-primary" />
              <span className={`flex-1 min-w-0 text-sm break-words ${textClassName}`}>{pickedLabel ?? tx.mapPointSaved}</span>
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {viewUrl && (
                  <a
                    href={viewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`inline-flex items-center gap-1 min-h-11 sm:min-h-0 text-sm font-medium underline underline-offset-2 hover:opacity-80 ${textClassName}`}
                  >
                    <ExternalLink size={14} aria-hidden="true" />
                    {tx.mapPointView}
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setPickedLabel(null);
                    onChange(withoutPoint(value));
                  }}
                  className={`inline-flex items-center gap-1 min-h-11 sm:min-h-0 text-sm font-medium hover:opacity-80 ${mutedClassName}`}
                >
                  <X size={14} aria-hidden="true" />
                  {tx.mapPointRemove}
                </button>
              </span>
            </div>
          )}
          {/* The map only exists here (Negocio) and only with a point: sign-up never loads its script. */}
          {hasMapPoint(value) && value && (
            <MapPointPicker
              latitude={value.latitude as number}
              longitude={value.longitude as number}
              onMove={(latitude, longitude) => {
                setPickedLabel(null);
                onChange(withMovedPoint(value, latitude, longitude));
              }}
            />
          )}
          <div className="relative">
            <input
              id={pointId}
              type="text"
              value={query}
              maxLength={MAX_QUERY}
              aria-describedby={`${pointId}-hint`}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={hasMapPoint(value) ? tx.mapPointChangePlaceholder : tx.mapPointSearchPlaceholder}
              className={inputClassName}
            />
            {searching && <Loader2 size={16} aria-hidden="true" className={`absolute right-3 top-1/2 -translate-y-1/2 animate-spin ${mutedClassName}`} />}
          </div>
          {unavailable && <p className={`text-xs ${mutedClassName}`}>{tx.mapPointUnavailable}</p>}
          {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
          {suggestionList}
          {noResults}
        </div>
      </div>
    );
  }

  // The input is always editable. A picked place is shown below it; typing over a pick clears the pick.
  return (
    <div className="relative space-y-1.5">
      <div className="relative">
        <input
          type="text"
          value={query}
          maxLength={300}
          onChange={(e) => {
            const text = e.target.value;
            setQuery(text);
            // The typed text is always the address (a draft without coordinates) until a suggestion is picked.
            onChange(text.trim().length >= 5 ? { address: text.trim() } : null);
          }}
          placeholder={value?.placeId ? value.address : tx.searchPlaceholder}
          className={inputClassName}
        />
        {searching && <Loader2 size={16} className={`absolute right-3 top-1/2 -translate-y-1/2 animate-spin ${mutedClassName}`} />}
      </div>
      {value?.placeId && (
        <div className={`flex items-start gap-2 rounded-xl px-3 py-2 ${panelClassName}`}>
          <MapPin size={16} className={`mt-0.5 shrink-0 ${mutedClassName}`} />
          <span className={`flex-1 text-sm break-words ${textClassName}`}>{value.address}</span>
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label={tx.clear}
            title={tx.clear}
            className={`shrink-0 p-1 rounded-lg hover:opacity-80 ${mutedClassName}`}
          >
            <X size={16} />
          </button>
        </div>
      )}
      {unavailable && <p className={`text-xs ${mutedClassName}`}>{tx.unavailableHint}</p>}
      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
      {suggestionList}
      {noResults}
    </div>
  );
}
