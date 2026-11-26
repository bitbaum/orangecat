/**
 * "What is the weather in Zurich?" answered from a forecast read just now,
 * never from a model's memory. Used by the chat (pre-read.ts) and by the
 * Cat's routines ("every morning at 8, send me the weather in Zurich").
 *
 * Free, and free for a product that sells credits (the owner, 2026-11-26: no
 * paid plans). Read 2026-11-26:
 *
 * - Forecast: MET Norway's Locationforecast 2.0 (api.met.no). Data under
 *   NLOD 2.0 and CC BY 4.0, credited "Based on data from MET Norway"
 *   (https://api.met.no/doc/License). Its terms
 *   (https://api.met.no/doc/TermsOfService): an identifying User-Agent with
 *   the site, coordinates to at most 4 decimals, total traffic under 20
 *   requests a second, and never repeating a request before its Expires.
 * - Place name → coordinates: OpenStreetMap's Nominatim, for searches a
 *   person triggers, at most 1 request a second, results cached, attribution
 *   shown (https://operations.osmfoundation.org/policies/nominatim/).
 *
 * Open-Meteo, used first, is free only for non-commercial use, which a
 * product selling credits is not.
 *
 * Nothing here calls a model. Every read has a timeout; a failure is said
 * plainly, never filled with a guess.
 */
import { todayIn } from '@bitbaum/whenkit';
import { APP_LOCALE } from '@/utils/locale';

export const MET_FORECAST_URL = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';
export const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search';
export const WEATHER_ATTRIBUTION =
  'Based on data from MET Norway (CC BY 4.0). Place lookup © OpenStreetMap contributors.';
/** Who is asking, as both services require: the site, so they can reach us. */
export const WEATHER_USER_AGENT = 'OrangeCat/1.0 (+https://orangecat.ch)';
/** One request may take this long; the answer goes on without it after that. */
const WEATHER_READ_MS = 6_000;
/** Nominatim allows one request a second; a little more, to be safe. */
const GEOCODE_GAP_MS = 1_100;
/** Places do not move: a found place is kept, up to this many. */
const GEOCODE_CACHE_MAX = 1_000;

const WEATHER_WORDS =
  /\b(weather|forecast|wetter(vorhersage)?|temperature outside|is it (going to )?rain(ing)?|will it rain|regnet es)\b/i;
/** Words that end a place name: "weather in Zurich today" is Zurich. */
const NOT_PLACE =
  /^(today|tonight|tomorrow|now|right|this|next|the|a|an|my|our|at|on|for|please|heute|morgen|jetzt|bitte|and|und)$/i;

/** A plain ask for the weather, and the place it names (or null for "here"). Pure. */
export function asksWeather(message: string): { place: string | null } | null {
  const text = message.slice(0, 400);
  if (!WEATHER_WORDS.test(text)) {
    return null;
  }
  // The place after the weather words first ("weather in Zurich"), else
  // anywhere ("In Zurich, will it rain?").
  const at = text.search(WEATHER_WORDS);
  const PLACE =
    /\b(?:in|for|at|für|im|bei)\s+((?:[\p{L}][\p{L}.'-]*)(?:[ -][\p{L}][\p{L}.'-]*){0,2})/iu;
  const m = text.slice(at).match(PLACE) ?? text.match(PLACE);
  if (!m) {
    return { place: null };
  }
  const words: string[] = [];
  for (const word of m[1].split(/\s+/)) {
    if (NOT_PLACE.test(word)) {
      break;
    }
    words.push(word);
  }
  const place = words.join(' ').replace(/[.'-]+$/, '');
  return { place: place.length >= 2 ? place : null };
}

/** "Europe/Zurich" → "Zurich": where a person is, when they name no place. Pure. */
export function placeFromZone(zone: string | null | undefined): string | null {
  const city = zone?.split('/').pop()?.replace(/_/g, ' ');
  return city && city !== 'UTC' && /^[\p{L} ]+$/u.test(city) ? city : null;
}

/** MET's symbol codes in words; "_day" / "_night" / "_polartwilight" do not change the weather. */
const SYMBOL: Record<string, string> = {
  clearsky: 'clear sky',
  fair: 'mainly clear',
  partlycloudy: 'partly cloudy',
  cloudy: 'cloudy',
  fog: 'fog',
  lightrain: 'light rain',
  rain: 'rain',
  heavyrain: 'heavy rain',
  lightrainshowers: 'light rain showers',
  rainshowers: 'rain showers',
  heavyrainshowers: 'heavy rain showers',
  lightsleet: 'light sleet',
  sleet: 'sleet',
  heavysleet: 'heavy sleet',
  lightsleetshowers: 'light sleet showers',
  sleetshowers: 'sleet showers',
  heavysleetshowers: 'heavy sleet showers',
  lightsnow: 'light snow',
  snow: 'snow',
  heavysnow: 'heavy snow',
  lightsnowshowers: 'light snow showers',
  snowshowers: 'snow showers',
  heavysnowshowers: 'heavy snow showers',
};

/** A symbol code in words; thunder is named whatever comes with it. Pure. */
export function weatherWords(symbol: unknown): string {
  const code = String(symbol ?? '').replace(/_(day|night|polartwilight)$/, '');
  if (/andthunder$/.test(code)) {
    // MET keeps two misspellings on purpose ("lightssleet…", "lightssnow…").
    const base = SYMBOL[code.replace(/andthunder$/, '').replace(/^lights(?=s)/, 'light')];
    return base ? `${base} and thunder` : 'thunder';
  }
  return SYMBOL[code] ?? 'mixed weather';
}

interface Step {
  time: string;
  data?: {
    instant?: { details?: { air_temperature?: number; wind_speed?: number } };
    next_1_hours?: {
      summary?: { symbol_code?: string };
      details?: { precipitation_amount?: number };
    };
    next_6_hours?: {
      summary?: { symbol_code?: string };
      details?: { precipitation_amount?: number };
    };
    next_12_hours?: { summary?: { symbol_code?: string } };
  };
}
export interface Forecast {
  properties?: { timeseries?: Step[] };
}

// Rounded first, and -0 is 0: -0.3 °C reads "0°C", never "-0°C".
const deg = (n: number) =>
  `${new Intl.NumberFormat(APP_LOCALE, { maximumFractionDigits: 0 }).format(Math.round(n) || 0)}°C`;
const mm = (n: number) =>
  `${new Intl.NumberFormat(APP_LOCALE, { maximumFractionDigits: 1 }).format(n)} mm`;

/** The calendar day of an instant in a zone, as YYYY-MM-DD. Pure. */
function dayIn(iso: string, zone: string): string {
  return todayIn(zone, new Date(iso));
}

/** The hour of an instant in a zone, 0–23. Pure. */
function hourIn(iso: string, zone: string): number {
  return Number(
    new Intl.DateTimeFormat(APP_LOCALE, {
      timeZone: zone,
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(iso))
  );
}

/** The forecast as the model and the person read it: now, today, tomorrow in their zone. Pure. */
export function weatherText(placeLabel: string, f: Forecast, zone = 'UTC'): string {
  const steps = f.properties?.timeseries ?? [];
  const lines = [`Weather in ${placeLabel} (MET Norway, read just now):`];
  const now = steps[0];
  const t = now?.data?.instant?.details?.air_temperature;
  if (typeof t === 'number') {
    const w = now?.data?.instant?.details?.wind_speed;
    // MET gives wind in m/s; people here read km/h.
    const wind = typeof w === 'number' ? `, wind ${Math.round(w * 3.6)} km/h` : '';
    const sky = now?.data?.next_1_hours?.summary?.symbol_code;
    lines.push(`- Now: ${deg(t)}, ${weatherWords(sky)}${wind}.`);
  }
  const days = [...new Set(steps.map(s => dayIn(s.time, zone)))].slice(0, 2);
  days.forEach((day, i) => {
    const inDay = steps.filter(s => dayIn(s.time, zone) === day);
    const temps = inDay
      .map(s => s.data?.instant?.details?.air_temperature)
      .filter((n): n is number => typeof n === 'number');
    if (temps.length === 0) {
      return;
    }
    // Rain: the hourly amounts where they exist, else the six-hourly ones
    // (beyond the first days MET gives only those), never both for one hour.
    const hourly = inDay.filter(s => s.data?.next_1_hours);
    const rain = (hourly.length ? hourly : inDay.filter(s => s.data?.next_6_hours)).reduce(
      (sum, s) =>
        sum +
        (s.data?.next_1_hours?.details?.precipitation_amount ??
          s.data?.next_6_hours?.details?.precipitation_amount ??
          0),
      0
    );
    // The day's sky is the one around midday where they are.
    const noon =
      inDay.find(s => hourIn(s.time, zone) >= 11 && hourIn(s.time, zone) <= 13) ?? inDay[0];
    const sky =
      noon.data?.next_12_hours?.summary?.symbol_code ??
      noon.data?.next_6_hours?.summary?.symbol_code ??
      noon.data?.next_1_hours?.summary?.symbol_code;
    lines.push(
      `- ${i === 0 ? 'Today' : 'Tomorrow'}: ${deg(Math.min(...temps))} to ${deg(Math.max(...temps))}, ${weatherWords(sky)}${rain >= 0.1 ? `, ${mm(rain)} of rain` : ', dry'}.`
    );
  });
  lines.push(WEATHER_ATTRIBUTION);
  return lines.join('\n');
}

interface Place {
  label: string;
  lat: number;
  lon: number;
}
const places = new Map<string, Place | null>();
const forecasts = new Map<string, { until: number; data: Forecast }>();
let nextGeocodeAt = 0;

/** Forget what was cached; for tests. */
export function resetWeatherCache(): void {
  places.clear();
  forecasts.clear();
  nextGeocodeAt = 0;
}

async function getJson(
  url: string,
  fetchImpl: typeof fetch
): Promise<{ body: unknown; expires: number | null }> {
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': WEATHER_USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(WEATHER_READ_MS),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const expires = Date.parse(res.headers?.get?.('expires') ?? '');
  return { body: await res.json(), expires: Number.isFinite(expires) ? expires : null };
}

async function findPlace(name: string, fetchImpl: typeof fetch): Promise<Place | null> {
  const key = name.trim().toLowerCase();
  if (places.has(key)) {
    return places.get(key) ?? null;
  }
  // One lookup a second across the whole app, as Nominatim asks.
  const wait = nextGeocodeAt - Date.now();
  nextGeocodeAt = Math.max(Date.now(), nextGeocodeAt) + GEOCODE_GAP_MS;
  if (wait > 0) {
    await new Promise(resolve => setTimeout(resolve, wait));
  }
  const { body } = await getJson(
    `${NOMINATIM_SEARCH_URL}?${new URLSearchParams({ q: name, format: 'jsonv2', limit: '1', addressdetails: '1', 'accept-language': 'en' })}`,
    fetchImpl
  );
  const hit = (
    body as Array<{ name?: string; lat?: string; lon?: string; address?: { country?: string } }>
  )?.[0];
  const lat = Number(hit?.lat);
  const lon = Number(hit?.lon);
  const place =
    hit && Number.isFinite(lat) && Number.isFinite(lon)
      ? { label: [hit.name || name, hit.address?.country].filter(Boolean).join(', '), lat, lon }
      : null;
  if (places.size >= GEOCODE_CACHE_MAX) {
    places.delete(places.keys().next().value as string);
  }
  places.set(key, place);
  return place;
}

async function readForecast(p: Place, fetchImpl: typeof fetch): Promise<Forecast> {
  // MET takes at most 4 decimals and answers 403 to more.
  const lat = p.lat.toFixed(4);
  const lon = p.lon.toFixed(4);
  const key = `${lat},${lon}`;
  const kept = forecasts.get(key);
  if (kept && kept.until > Date.now()) {
    return kept.data;
  }
  const { body, expires } = await getJson(
    `${MET_FORECAST_URL}?${new URLSearchParams({ lat, lon })}`,
    fetchImpl
  );
  // Never ask again before MET's Expires; without one, half an hour.
  forecasts.set(key, { until: expires ?? Date.now() + 30 * 60_000, data: body as Forecast });
  return body as Forecast;
}

export interface WeatherRead {
  ok: boolean;
  text: string;
}

/** Find the place, read its forecast and say it. Never throws. */
export async function readWeather(
  place: string | null,
  fetchImpl: typeof fetch = fetch,
  zone: string | null = null
): Promise<WeatherRead> {
  if (!place) {
    return {
      ok: false,
      text: 'No place was named and none is known for them. Ask which place they mean; do not guess the weather.',
    };
  }
  try {
    const found = await findPlace(place, fetchImpl);
    if (!found) {
      return {
        ok: false,
        text: `No place called "${place}" was found for the weather. Ask them to name it another way; do not guess.`,
      };
    }
    const forecast = await readForecast(found, fetchImpl);
    return { ok: true, text: weatherText(found.label, forecast, zone || 'UTC') };
  } catch {
    return {
      ok: false,
      text: 'The weather could not be read just now. Say so; do not give a forecast from memory.',
    };
  }
}
