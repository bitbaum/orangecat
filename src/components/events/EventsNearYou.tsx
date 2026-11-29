'use client';

/**
 * "What's on near me tonight?" — upcoming public events, filterable by the
 * music. It opens on every upcoming public event (online first, then by
 * date); the browser's location, or a place the visitor types (geocoded by
 * OpenStreetMap), narrows it to the ones around there, nearest first. Never
 * stores either.
 */

import { useEffect, useState } from 'react';
import { API_ROUTES } from '@/config/api-routes';
import Link from '@/components/ui/Link';
import { eventZone, formatEventShort } from '@/domain/events/time';
import { LocateFixed, MapPin, Music, Search } from 'lucide-react';
import Button from '@/components/ui/Button';
import { ROUTES } from '@/config/routes';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { MUSIC_GENRES } from '@/config/event-crew';
import { formatCurrency } from '@/services/currency';
import { searchNominatim } from '@/lib/nominatim';
import type { NearbyEvent } from '@/domain/events/nearby';
import type { UpcomingEvent } from '@/domain/events/upcoming';

type Point = { lat: number; lng: number; label: string };

const RADII_KM = [5, 25, 100] as const;

// One sentence per way it fails, each with the way forward: telling someone
// who was never asked that they "did not share" sends them to the wrong fix.
const GEO_ERRORS: Record<number, string> = {
  0: 'Could not find your location — type a place instead.',
  1: 'Location is blocked for this site. Allow it in your browser settings, or type a place.',
  2: 'Your device could not work out where it is — type a place instead.',
  3: 'Finding your location took too long. Try again, or type a place.',
};

/** "3 km" around a point; "Online" for an online event with no point. */
function distanceLabel(ev: NearbyEvent | UpcomingEvent): string {
  if (typeof ev.distance_km === 'number') {
    return `${ev.distance_km < 1 ? '<1' : Math.round(ev.distance_km)} km`;
  }
  return 'is_online' in ev && ev.is_online ? 'Online' : '';
}

export default function EventsNearYou() {
  const [point, setPoint] = useState<Point | null>(null);
  const [place, setPlace] = useState('');
  const [genre, setGenre] = useState('');
  const [radius, setRadius] = useState<number>(25);
  const [events, setEvents] = useState<Array<NearbyEvent | UpcomingEvent> | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  /** No point: every upcoming public event. A point narrows to around it. */
  async function search(at: Point | null, nextGenre = genre, nextRadius = radius) {
    setPoint(at);
    setLoading(true);
    setStatus(null);
    try {
      const params = new URLSearchParams({
        ...(at && {
          lat: String(at.lat),
          lng: String(at.lng),
          radius_km: String(nextRadius),
        }),
        ...(nextGenre && { genre: nextGenre }),
      });
      const res = await fetch(`${API_ROUTES.EVENTS.NEARBY}?${params}`);
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message || 'Search failed');
      }
      setEvents(json.data.events as Array<NearbyEvent | UpcomingEvent>);
    } catch {
      setStatus(
        at
          ? 'Could not load events nearby. Try again in a moment.'
          : 'Could not load upcoming events. Try again in a moment.'
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void search(null);
    // The opening list, once; later searches are the visitor's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function useMyLocation() {
    if (!navigator.geolocation) {
      setStatus('Your browser does not share a location — type a place instead.');
      return;
    }
    setStatus('Finding you…');
    navigator.geolocation.getCurrentPosition(
      pos => search({ lat: pos.coords.latitude, lng: pos.coords.longitude, label: 'you' }),
      err => setStatus(GEO_ERRORS[err.code] ?? GEO_ERRORS[0] ?? null),
      { timeout: 10000, maximumAge: 300000 }
    );
  }

  async function searchPlace(e: React.FormEvent) {
    e.preventDefault();
    const [hit] = await searchNominatim(place, 1);
    if (hit?.lat === undefined || hit.lon === undefined) {
      setStatus(`Could not find "${place}". Try a city or a street.`);
      return;
    }
    search({ lat: hit.lat, lng: hit.lon, label: hit.mainText });
  }

  const refilter = (nextGenre: string, nextRadius: number) => {
    setGenre(nextGenre);
    setRadius(nextRadius);
    search(point, nextGenre, nextRadius);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button variant="outline" onClick={useMyLocation} disabled={loading}>
          <LocateFixed className="mr-2 h-4 w-4" />
          Near me
        </Button>
        <form onSubmit={searchPlace} className="flex min-w-0 flex-1 gap-2">
          <input
            value={place}
            onChange={e => setPlace(e.target.value)}
            placeholder="Or a place: Zürich, Lisbon, 10115 Berlin…"
            aria-label="Place to search around"
            className="min-h-11 w-full min-w-0 rounded-md border border-default bg-surface-base px-3 text-sm text-fg-primary"
          />
          <Button type="submit" variant="outline" disabled={loading || place.trim().length < 2}>
            <Search className="mr-2 h-4 w-4" aria-hidden="true" />
            Search
          </Button>
        </form>
      </div>

      <div className="flex flex-wrap gap-2">
        <select
          value={genre}
          onChange={e => refilter(e.target.value, radius)}
          aria-label="Music"
          className="min-h-11 rounded-md border border-default bg-surface-base px-3 text-sm text-fg-primary"
        >
          <option value="">Any music</option>
          {MUSIC_GENRES.map(g => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
        <select
          value={radius}
          onChange={e => refilter(genre, Number(e.target.value))}
          aria-label="Distance"
          className="min-h-11 rounded-md border border-default bg-surface-base px-3 text-sm text-fg-primary"
        >
          {RADII_KM.map(r => (
            <option key={r} value={r}>
              Within {r} km
            </option>
          ))}
        </select>
      </div>

      {status && <p className="text-sm text-fg-secondary">{status}</p>}

      {events && events.length > 0 && (
        <p className="mb-0 text-sm text-fg-secondary">
          {point ? (
            <>
              Near {point.label}, within {radius} km.{' '}
              <button
                type="button"
                onClick={() => search(null)}
                className="min-h-11 underline underline-offset-4"
              >
                Show everywhere
              </button>
            </>
          ) : (
            'Coming up, online first. Near me or a place narrows it.'
          )}
        </p>
      )}

      {events && events.length === 0 && !point && (
        <p className="text-sm text-fg-secondary">
          Nothing coming up{genre ? ` playing ${genre}` : ''} yet.{' '}
          <Link href={ENTITY_REGISTRY.event.createPath} className="underline underline-offset-4">
            Host the first one
          </Link>
          .
        </p>
      )}

      {events && events.length === 0 && point && (
        <p className="text-sm text-fg-secondary">
          Nothing on within {radius} km{genre ? ` playing ${genre}` : ''} yet.{' '}
          {radius < RADII_KM[RADII_KM.length - 1] ? 'Widen the distance, or ' : ''}
          <Link href={ENTITY_REGISTRY.event.createPath} className="underline underline-offset-4">
            host the first one
          </Link>
          .
        </p>
      )}

      {events && events.length > 0 && (
        <ul className="divide-y divide-default rounded-xl border border-default">
          {events.map(ev => (
            <li key={ev.id}>
              <Link
                href={ROUTES.EVENTS.VIEW(ev.id)}
                className="flex flex-col gap-1 p-4 transition-colors hover:bg-surface-raised"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 break-words font-medium text-fg-primary">
                    {ev.title}
                  </span>
                  <span className="shrink-0 text-sm text-fg-secondary">{distanceLabel(ev)}</span>
                </div>
                <div className="text-sm text-fg-secondary">
                  {formatEventShort(ev.start_date, eventZone(ev))}
                  {' · '}
                  {ev.is_free || !ev.ticket_price
                    ? 'Free'
                    : formatCurrency(Number(ev.ticket_price), ev.currency || 'CHF')}
                </div>
                {(ev.venue_name || ev.venue_city) && (
                  <div className="flex items-center gap-1 text-sm text-fg-secondary">
                    <MapPin className="h-3.5 w-3.5 shrink-0" />
                    <span className="min-w-0 break-words">
                      {[ev.venue_name, ev.venue_city].filter(Boolean).join(', ')}
                    </span>
                  </div>
                )}
                {ev.music_genres.length > 0 && (
                  <div className="flex items-center gap-1 text-sm text-fg-secondary">
                    <Music className="h-3.5 w-3.5 shrink-0" />
                    <span className="min-w-0 break-words">{ev.music_genres.join(' · ')}</span>
                  </div>
                )}
                {ev.vibe && <div className="break-words text-sm text-fg-primary">{ev.vibe}</div>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
