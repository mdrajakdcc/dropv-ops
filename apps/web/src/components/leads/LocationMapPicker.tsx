import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { api } from '../../api';
import {
  GeocodedAddress,
  getGoogleMapsApiKey,
  loadGoogleMaps,
  looksLikeLatLngPair,
  looksLikeMapsUrl,
  mapsUrlFor,
  MapsPin,
  parseGeocoderResult,
  resolveMapsInput,
  US_MAP_CENTER,
  US_MAP_ZOOM,
} from '../../lib/googleMaps';

const DEFAULT_ZOOM = US_MAP_ZOOM;
const PIN_ZOOM = 16;

export type LocationMapChange = {
  mapsPin: MapsPin;
} & GeocodedAddress;

type Props = {
  value: MapsPin;
  disabled?: boolean;
  onChange: (next: LocationMapChange) => void;
};

export function LocationMapPicker({ value, disabled, onChange }: Props) {
  const apiKey = getGoogleMapsApiKey();
  const mapEl = useRef<HTMLDivElement>(null);
  const searchEl = useRef<HTMLInputElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const markerRef = useRef<google.maps.Marker | null>(null);
  const geocoderRef = useRef<google.maps.Geocoder | null>(null);
  const autocompleteRef = useRef<google.maps.places.Autocomplete | null>(null);
  const applyLatLngRef = useRef<
    ((lat: number, lng: number, opts?: { fromPlace?: google.maps.places.PlaceResult; url?: string }) => Promise<void>) | null
  >(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    apiKey ? 'loading' : 'error'
  );
  const [error, setError] = useState(
    apiKey ? '' : 'Set VITE_GOOGLE_MAPS_API_KEY in .env and restart the web app.'
  );
  const [urlDraft, setUrlDraft] = useState(() => value.url?.trim() || '');
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkHint, setLinkHint] = useState<string | null>(null);
  const [pinChosen, setPinChosen] = useState(() => Boolean(value.url?.trim()));

  useEffect(() => {
    // Only show a saved/pasted URL — never invent a link for the default map center
    setUrlDraft(value.url?.trim() || '');
    if (value.url?.trim()) setPinChosen(true);
  }, [value.url]);

  useEffect(() => {
    if (!apiKey || !mapEl.current) return;
    let cancelled = false;

    (async () => {
      try {
        await loadGoogleMaps(apiKey);
        if (cancelled || !mapEl.current) return;

        const center = {
          lat: Number.isFinite(value.lat) ? value.lat : US_MAP_CENTER.lat,
          lng: Number.isFinite(value.lng) ? value.lng : US_MAP_CENTER.lng,
        };
        const hasPin = Boolean(value.url?.trim());

        const map = new google.maps.Map(mapEl.current, {
          center,
          zoom: hasPin ? PIN_ZOOM : DEFAULT_ZOOM,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          zoomControl: true,
          gestureHandling: disabled ? 'none' : 'greedy',
          clickableIcons: false,
        });
        mapRef.current = map;
        geocoderRef.current = new google.maps.Geocoder();

        const marker = new google.maps.Marker({
          map,
          position: center,
          draggable: !disabled,
          title: 'Delivery location',
        });
        markerRef.current = marker;

        async function applyLatLng(
          lat: number,
          lng: number,
          opts?: { fromPlace?: google.maps.places.PlaceResult; url?: string }
        ) {
          const pin: MapsPin = {
            lat,
            lng,
            url: opts?.url?.trim() || mapsUrlFor({ lat, lng }),
          };
          marker.setPosition(pin);
          map.panTo(pin);
          if ((map.getZoom() || 0) < PIN_ZOOM - 1) map.setZoom(PIN_ZOOM);

          let parsed: GeocodedAddress = {};
          if (opts?.fromPlace?.address_components) {
            parsed = parseGeocoderResult(opts.fromPlace as unknown as google.maps.GeocoderResult);
            if (!parsed.addressLine && opts.fromPlace.formatted_address) {
              parsed.addressLine = opts.fromPlace.formatted_address;
            }
          } else if (geocoderRef.current) {
            try {
              const { results } = await geocoderRef.current.geocode({ location: { lat, lng } });
              if (results?.[0]) parsed = parseGeocoderResult(results[0]);
            } catch {
              /* keep pin even if reverse geocode fails */
            }
          }

          onChangeRef.current({ mapsPin: pin, ...parsed });
          setUrlDraft(pin.url || '');
          setPinChosen(true);
          setLinkHint(null);
        }

        applyLatLngRef.current = applyLatLng;

        if (!disabled) {
          map.addListener('click', (e: google.maps.MapMouseEvent) => {
            const lat = e.latLng?.lat();
            const lng = e.latLng?.lng();
            if (lat == null || lng == null) return;
            void applyLatLng(lat, lng);
          });
          marker.addListener('dragend', () => {
            const pos = marker.getPosition();
            if (!pos) return;
            void applyLatLng(pos.lat(), pos.lng());
          });
        }

        if (searchEl.current && !disabled) {
          const ac = new google.maps.places.Autocomplete(searchEl.current, {
            fields: ['geometry', 'formatted_address', 'address_components', 'name'],
            componentRestrictions: { country: ['us'] },
          });
          ac.bindTo('bounds', map);
          autocompleteRef.current = ac;
          ac.addListener('place_changed', () => {
            const place = ac.getPlace();
            const loc = place.geometry?.location;
            if (!loc) return;
            void applyLatLng(loc.lat(), loc.lng(), { fromPlace: place });
          });
        }

        setStatus('ready');
      } catch (err: any) {
        if (cancelled) return;
        setStatus('error');
        setError(err?.message || 'Could not load Google Maps');
      }
    })();

    return () => {
      cancelled = true;
      applyLatLngRef.current = null;
      if (autocompleteRef.current) {
        google.maps.event.clearInstanceListeners(autocompleteRef.current);
        autocompleteRef.current = null;
      }
      if (markerRef.current) {
        google.maps.event.clearInstanceListeners(markerRef.current);
        markerRef.current.setMap(null);
        markerRef.current = null;
      }
      if (mapRef.current) {
        google.maps.event.clearInstanceListeners(mapRef.current);
        mapRef.current = null;
      }
    };
    // Mount once per key/disabled; pin sync handled below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey, disabled]);

  useEffect(() => {
    const marker = markerRef.current;
    const map = mapRef.current;
    if (!marker || !map || status !== 'ready') return;
    const pos = marker.getPosition();
    if (pos && Math.abs(pos.lat() - value.lat) < 1e-7 && Math.abs(pos.lng() - value.lng) < 1e-7) {
      return;
    }
    const next = { lat: value.lat, lng: value.lng };
    marker.setPosition(next);
    map.panTo(next);
  }, [value.lat, value.lng, status]);

  useEffect(() => {
    markerRef.current?.setDraggable(!disabled);
  }, [disabled]);

  async function resolveAndApply(raw: string): Promise<boolean> {
    const text = raw.trim();
    if (!text) return false;
    if (!looksLikeMapsUrl(text) && !looksLikeLatLngPair(text)) return false;

    setLinkBusy(true);
    setLinkHint(null);
    try {
      const resolved = await resolveMapsInput(text, {
        expandShortUrl: async (url) => {
          const res = await api<{ data?: { url?: string } }>('/integrations/maps/resolve', {
            method: 'POST',
            json: { url },
          });
          return res.data?.url;
        },
        geocode: async (query) => {
          if (!geocoderRef.current) return null;
          const { results } = await geocoderRef.current.geocode({
            address: query,
            componentRestrictions: { country: 'US' },
          });
          return results?.[0] || null;
        },
      });

      if (!resolved) {
        setLinkHint('Could not read a location from that Google Maps link.');
        return true;
      }

      if (applyLatLngRef.current) {
        await applyLatLngRef.current(resolved.lat, resolved.lng, { url: resolved.url });
      } else {
        // Map not ready yet — still push pin + reverse geocode later via parent
        onChangeRef.current({
          mapsPin: { lat: resolved.lat, lng: resolved.lng, url: resolved.url },
        });
        setUrlDraft(resolved.url);
      }
      setLinkHint('Location loaded from map link.');
      if (searchEl.current) searchEl.current.value = '';
      return true;
    } catch (err: any) {
      setLinkHint(err?.message || 'Could not open that map link.');
      return true;
    } finally {
      setLinkBusy(false);
    }
  }

  async function onSearchKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    // Never submit the parent convert form from this search field
    e.preventDefault();
    e.stopPropagation();
    const text = e.currentTarget.value.trim();
    if (!looksLikeMapsUrl(text) && !looksLikeLatLngPair(text)) return;
    await resolveAndApply(text);
  }

  async function onSearchPaste(e: ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData('text')?.trim() || '';
    if (!looksLikeMapsUrl(pasted) && !looksLikeLatLngPair(pasted)) return;
    // Let the value land, then resolve
    window.setTimeout(() => {
      void resolveAndApply(pasted);
    }, 0);
  }

  async function onApplyUrl() {
    await resolveAndApply(urlDraft);
  }

  function onUrlKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    e.stopPropagation();
    void onApplyUrl();
  }

  return (
    <div className={`lead-map-picker${disabled ? ' is-disabled' : ''}`}>
      <label className="lead-field lead-form-wide">
        <span>Find on map</span>
        <input
          ref={searchEl}
          type="search"
          disabled={disabled || status !== 'ready' || linkBusy}
          placeholder="Search a US address, or paste a Google Maps link…"
          autoComplete="off"
          onKeyDown={onSearchKeyDown}
          onPaste={onSearchPaste}
        />
        <small>
          Search a place, paste a Google Maps / maps.app.goo.gl link, click the map, or drag the pin.
        </small>
      </label>

      <div className="lead-map-frame lead-form-wide" aria-label="Delivery location map">
        {status === 'loading' && <div className="lead-map-overlay">Loading map…</div>}
        {status === 'error' && (
          <div className="lead-map-overlay is-error">
            <strong>Map unavailable</strong>
            <p>{error}</p>
          </div>
        )}
        {linkBusy && <div className="lead-map-overlay">Reading map link…</div>}
        <div ref={mapEl} className="lead-map-canvas" />
      </div>

      {status === 'ready' && (
        <div className="lead-map-pin-meta lead-form-wide">
          {pinChosen ? (
            <p className="lead-map-coords">
              Pin · {value.lat.toFixed(5)}, {value.lng.toFixed(5)}
            </p>
          ) : null}
          <div className="lead-map-url-row">
            <label className="lead-field">
              <span>Map pin URL</span>
              <input
                type="url"
                disabled={disabled || linkBusy}
                value={urlDraft}
                onChange={(e) => {
                  setUrlDraft(e.target.value);
                  setLinkHint(null);
                }}
                onKeyDown={onUrlKeyDown}
                onPaste={(e) => {
                  const pasted = e.clipboardData.getData('text')?.trim() || '';
                  if (!looksLikeMapsUrl(pasted) && !looksLikeLatLngPair(pasted)) return;
                  window.setTimeout(() => {
                    setUrlDraft(pasted);
                    void resolveAndApply(pasted);
                  }, 0);
                }}
                placeholder="Paste Google Maps link here"
                aria-label="Google Maps pin URL"
              />
              <small>
                Paste any Google Maps share link to drop the pin and fill address fields.
                {urlDraft.trim() ? (
                  <>
                    {' '}
                    <a href={urlDraft.trim()} target="_blank" rel="noreferrer">
                      Open current pin
                    </a>
                  </>
                ) : null}
              </small>
            </label>
            {!disabled && (
              <button
                type="button"
                className="secondary btn-compact"
                disabled={linkBusy || !urlDraft.trim()}
                onClick={() => void onApplyUrl()}
              >
                {linkBusy ? 'Loading…' : 'Apply link'}
              </button>
            )}
          </div>
          {linkHint && <p className="lead-map-link-hint">{linkHint}</p>}
        </div>
      )}
    </div>
  );
}
