// src/lib/google-maps-browser.ts
// Ticket #206: loads the map script in the browser, once, only where a map is shown (Negocio). It uses its own browser
// key (NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY), restricted in Google Cloud by website and to the Maps JavaScript API.
// The server key (GOOGLE_MAPS_API_KEY) never reaches the browser. No key means no map: the address search still works.
// No npm package: the script is added by hand and only the few classes used are typed here.

/** The browser key, inlined at build time. Empty: the map is not offered. */
const BROWSER_KEY = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY ?? "").trim();

const SCRIPT_ID = "google-maps-browser";
const READY_CALLBACK = "__googleMapsBrowserReady";
/** A script that never answers is treated as a failure, so the screen does not wait forever. */
const LOAD_TIMEOUT_MS = 15_000;

export interface LatLngLike {
  lat(): number;
  lng(): number;
}

export interface MapClickEvent {
  readonly latLng: LatLngLike | null;
}

interface Listener {
  remove(): void;
}

export interface MapInstance {
  panTo(position: { lat: number; lng: number }): void;
  addListener(event: "click", handler: (event: MapClickEvent) => void): Listener;
}

export interface MarkerInstance {
  setPosition(position: { lat: number; lng: number }): void;
  getPosition(): LatLngLike | null | undefined;
  setMap(map: MapInstance | null): void;
  addListener(event: "dragend", handler: () => void): Listener;
}

export interface MapsApi {
  Map: new (element: HTMLElement, options: Record<string, unknown>) => MapInstance;
  Marker: new (options: Record<string, unknown>) => MarkerInstance;
}

interface GoogleGlobal {
  maps: { importLibrary(name: string): Promise<Record<string, unknown>> };
}

type MapsWindow = Window & {
  google?: GoogleGlobal;
  gm_authFailure?: () => void;
  [READY_CALLBACK]?: () => void;
};

export function hasBrowserMapsKey(): boolean {
  return BROWSER_KEY !== "";
}

let loading: Promise<MapsApi> | null = null;
const authFailureListeners = new Set<() => void>();

/** Called when Google refuses the key (wrong website, API off, quota): every open map hides itself. */
export function onMapsAuthFailure(listener: () => void): () => void {
  authFailureListeners.add(listener);
  return () => authFailureListeners.delete(listener);
}

async function librariesOf(google: GoogleGlobal): Promise<MapsApi> {
  const [maps, marker] = await Promise.all([google.maps.importLibrary("maps"), google.maps.importLibrary("marker")]);
  return { Map: maps.Map as MapsApi["Map"], Marker: marker.Marker as MapsApi["Marker"] };
}

function injectScript(win: MapsWindow): Promise<GoogleGlobal> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error("maps_timeout")), LOAD_TIMEOUT_MS);
    win[READY_CALLBACK] = () => {
      window.clearTimeout(timer);
      if (win.google?.maps) resolve(win.google);
      else reject(new Error("maps_missing"));
    };
    const params = new URLSearchParams({ key: BROWSER_KEY, v: "weekly", loading: "async", callback: READY_CALLBACK });
    const script = document.createElement("script");
    script.id = SCRIPT_ID;
    script.async = true;
    script.src = `https://maps.googleapis.com/maps/api/js?${params.toString()}`;
    script.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error("maps_script_failed"));
    };
    document.head.appendChild(script);
  });
}

/** The map classes, loading the script the first time. Rejects without a key, off the browser, or on any failure. */
export function loadGoogleMaps(): Promise<MapsApi> {
  if (typeof window === "undefined" || !hasBrowserMapsKey()) return Promise.reject(new Error("maps_unavailable"));
  if (loading) return loading;
  const win = window as MapsWindow;
  // Google calls this global when the key is refused; the map it drew would only show its own error box.
  win.gm_authFailure = () => authFailureListeners.forEach((listener) => listener());
  const google = win.google?.maps ? Promise.resolve(win.google) : injectScript(win);
  loading = google.then(librariesOf).catch((error: unknown) => {
    loading = null;
    document.getElementById(SCRIPT_ID)?.remove();
    throw error;
  });
  return loading;
}
