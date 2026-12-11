const CALLBACK = '__dropvGoogleMapsInit';

let loadPromise: Promise<typeof google> | null = null;

export function getGoogleMapsApiKey(): string {
  return (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';
}

/** Load Maps JS API once (Places + Geocoder). */
export function loadGoogleMaps(apiKey = getGoogleMapsApiKey()): Promise<typeof google> {
  if (!apiKey) {
    return Promise.reject(new Error('Google Maps API key is not configured'));
  }
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Maps is only available in the browser'));
  }
  if (window.google?.maps) {
    return Promise.resolve(window.google);
  }
  if (loadPromise) return loadPromise;

  loadPromise = new Promise((resolve, reject) => {
    const prev = (window as unknown as Record<string, unknown>)[CALLBACK];
    (window as unknown as Record<string, unknown>)[CALLBACK] = () => {
      if (typeof prev === 'function') {
        try {
          (prev as () => void)();
        } catch {
          /* ignore */
        }
      }
      delete (window as unknown as Record<string, unknown>)[CALLBACK];
      if (window.google?.maps) resolve(window.google);
      else reject(new Error('Google Maps failed to initialize'));
    };

    const existing = document.querySelector<HTMLScriptElement>('script[data-dropv-google-maps]');
    if (existing) {
      existing.addEventListener('error', () => {
        loadPromise = null;
        reject(new Error('Failed to load Google Maps'));
      });
      return;
    }

    const script = document.createElement('script');
    script.dataset.dropvGoogleMaps = '1';
    script.async = true;
    script.defer = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=places&region=us&callback=${CALLBACK}`;
    script.onerror = () => {
      loadPromise = null;
      reject(new Error('Failed to load Google Maps'));
    };
    document.head.appendChild(script);
  });

  return loadPromise;
}

export type MapsPin = { lat: number; lng: number; url?: string };

export type GeocodedAddress = {
  /** Street address, e.g. "123 Main St" */
  addressLine?: string;
  city?: string;
  /** 2-letter US state code */
  state?: string;
  zip?: string;
};

function component(
  components: google.maps.GeocoderAddressComponent[] | undefined,
  type: string,
  form: 'long_name' | 'short_name' = 'long_name'
): string | undefined {
  return components?.find((c) => c.types.includes(type))?.[form];
}

export function parseGeocoderResult(result: google.maps.GeocoderResult): GeocodedAddress {
  const parts = result.address_components;
  const city =
    component(parts, 'locality') ||
    component(parts, 'sublocality_level_1') ||
    component(parts, 'sublocality') ||
    component(parts, 'postal_town') ||
    component(parts, 'administrative_area_level_3');
  const stateShort = component(parts, 'administrative_area_level_1', 'short_name');
  const state = stateShort && /^[A-Z]{2}$/.test(stateShort) ? stateShort : undefined;
  const postal = component(parts, 'postal_code');
  const suffix = component(parts, 'postal_code_suffix');
  const zip = postal ? (suffix ? `${postal}-${suffix}` : postal) : undefined;
  const streetNumber = component(parts, 'street_number');
  const route = component(parts, 'route', 'short_name') || component(parts, 'route');
  const street = [streetNumber, route].filter(Boolean).join(' ');
  const addressLine =
    street || (result.formatted_address ? result.formatted_address.split(',')[0]?.trim() : undefined);

  return { addressLine, city, state, zip };
}

/** Default map view when no pin is set — geographic center of the contiguous US. */
export const US_MAP_CENTER = { lat: 39.8283, lng: -98.5795 };
export const US_MAP_ZOOM = 4;

export function mapsUrlFor(pin: MapsPin): string {
  const saved = pin.url?.trim();
  if (saved) return saved;
  if (Number.isFinite(pin.lat) && Number.isFinite(pin.lng)) {
    return `https://www.google.com/maps?q=${pin.lat},${pin.lng}`;
  }
  return '';
}

const PLACEHOLDER_LAT = US_MAP_CENTER.lat;
const PLACEHOLDER_LNG = US_MAP_CENTER.lng;

export function isPlaceholderMapsPin(lat?: number | null, lng?: number | null): boolean {
  if (lat == null || lng == null) return true;
  const nlat = Number(lat);
  const nlng = Number(lng);
  if (!Number.isFinite(nlat) || !Number.isFinite(nlng)) return true;
  return Math.abs(nlat - PLACEHOLDER_LAT) < 0.0001 && Math.abs(nlng - PLACEHOLDER_LNG) < 0.0001;
}

/** Saved pin URL, coordinates, or a Maps search from the written address. */
export function googleMapsLinkFromLocation(opts: {
  url?: string | null;
  lat?: number | null;
  lng?: number | null;
  address?: string | null;
}): string {
  const saved = String(opts.url || '').trim();
  if (saved) return saved;
  if (opts.lat != null && opts.lng != null && !isPlaceholderMapsPin(opts.lat, opts.lng)) {
    return mapsUrlFor({ lat: Number(opts.lat), lng: Number(opts.lng) });
  }
  const address = String(opts.address || '').trim();
  if (address) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
  }
  return '';
}

const MAPS_LINK_RE =
  /(?:maps\.app\.goo\.gl|goo\.gl\/maps|(?:www\.)?google\.[^/\s]+\/maps|(?:maps\.)?google\.[^\s/]+)/i;

export function looksLikeMapsUrl(text: string): boolean {
  return MAPS_LINK_RE.test(text.trim());
}

export function looksLikeLatLngPair(text: string): boolean {
  return /^-?\d{1,3}(?:\.\d+)?\s*,\s*-?\d{1,3}(?:\.\d+)?$/.test(text.trim());
}

function isValidLatLng(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

function decodeMapsFragment(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' ')).trim();
  } catch {
    return value.replace(/\+/g, ' ').trim();
  }
}

/** Prefer pin markers (!3d!4d) over camera center (@lat,lng). */
export function parseLatLngFromMapsText(raw: string): { lat: number; lng: number } | null {
  const text = raw.trim();
  if (!text) return null;

  const plain = text.match(/^(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (plain) {
    const lat = Number(plain[1]);
    const lng = Number(plain[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  const pinMatch = text.match(/!3d(-?\d{1,3}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/);
  if (pinMatch) {
    const lat = Number(pinMatch[1]);
    const lng = Number(pinMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  const queryCoord = text.match(
    /[?&#](?:q|query|destination|center|ll)=(-?\d{1,3}(?:\.\d+)?)(?:%2C|,|\s)+(-?\d{1,3}(?:\.\d+)?)/i
  );
  if (queryCoord) {
    const lat = Number(queryCoord[1]);
    const lng = Number(queryCoord[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  const pathCoord = text.match(/\/(?:search|dir)\/(-?\d{1,3}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)/);
  if (pathCoord) {
    const lat = Number(pathCoord[1]);
    const lng = Number(pathCoord[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  const atMatch = text.match(/@(-?\d{1,3}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)/);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  return null;
}

export function extractMapsPlaceQuery(raw: string): string | null {
  const text = raw.trim();
  const place = text.match(/\/place\/([^/@]+)/);
  if (place?.[1]) {
    const name = decodeMapsFragment(place[1]);
    if (name && !/^-?\d/.test(name)) return name;
  }

  const q = text.match(/[?&#](?:q|query)=([^&]+)/i);
  if (q?.[1]) {
    const decoded = decodeMapsFragment(q[1]);
    if (decoded && !/^-?\d{1,3}(?:\.\d+)?\s*,/.test(decoded)) return decoded;
  }

  return null;
}

export function isShortMapsUrl(text: string): boolean {
  return /(?:maps\.app\.goo\.gl|goo\.gl\/maps)\//i.test(text.trim());
}

export function normalizeMapsUrlInput(raw: string): string {
  const text = raw.trim();
  if (!text) return '';
  if (/^https?:\/\//i.test(text)) return text;
  if (/^(?:www\.)?google\./i.test(text) || /^(?:maps\.)?google\./i.test(text)) {
    return `https://${text}`;
  }
  if (/^maps\.app\.goo\.gl\//i.test(text) || /^goo\.gl\/maps\//i.test(text)) {
    return `https://${text}`;
  }
  return text;
}

export type ResolvedMapsLink = {
  lat: number;
  lng: number;
  url: string;
};

type ResolveMapsOptions = {
  expandShortUrl?: (url: string) => Promise<string | null | undefined>;
  geocode?: (query: string) => Promise<google.maps.GeocoderResult | null | undefined>;
};

/**
 * Resolve a Google Maps share link / short link / lat,lng into coordinates.
 * Saves the original (or expanded) URL on the pin.
 */
export async function resolveMapsInput(
  raw: string,
  opts: ResolveMapsOptions = {}
): Promise<ResolvedMapsLink | null> {
  let working = normalizeMapsUrlInput(raw);
  if (!working) return null;

  const originalUrl = looksLikeMapsUrl(working) ? working : '';

  let coords = parseLatLngFromMapsText(working);
  if (!coords && isShortMapsUrl(working) && opts.expandShortUrl) {
    try {
      const expanded = await opts.expandShortUrl(working);
      if (expanded) {
        working = expanded;
        coords = parseLatLngFromMapsText(expanded);
      }
    } catch {
      /* fall through to place query */
    }
  }

  if (!coords && opts.geocode) {
    const placeQuery = extractMapsPlaceQuery(working);
    if (placeQuery) {
      try {
        const result = await opts.geocode(placeQuery);
        const loc = result?.geometry?.location;
        if (loc) {
          coords = { lat: loc.lat(), lng: loc.lng() };
        }
      } catch {
        /* ignore */
      }
    }
  }

  if (!coords && looksLikeLatLngPair(working)) {
    coords = parseLatLngFromMapsText(working);
  }

  if (!coords) return null;

  const url =
    (originalUrl && !isShortMapsUrl(originalUrl) ? originalUrl : '') ||
    (looksLikeMapsUrl(working) ? working : '') ||
    mapsUrlFor(coords);

  return { lat: coords.lat, lng: coords.lng, url };
}
