/**
 * "What is the weather in Zurich?" answered from a forecast read just now,
 * never from a model's memory. Used by the chat (pre-read.ts) and by the
 * Cat's routines ("every morning at 8, send me the weather in Zurich").
 *
 * Source: Open-Meteo (open-meteo.com), keyless. Its terms (read 2026-11-15,
 * https://open-meteo.com/en/terms): the free API is for non-commercial use,
 * under 10,000 calls a day, 5,000 an hour and 600 a minute, and the data is
 * CC BY 4.0, so every answer names the source. Place names are found with
 * its geocoding API, then the forecast is read for that point.
 *
 * Nothing here calls a model. Every read has a timeout; a failure is said
 * plainly, never filled with a guess.
 */
import { APP_LOCALE } from '@/utils/locale';

export const OPEN_METEO_FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
export const OPEN_METEO_GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';
export const WEATHER_ATTRIBUTION = 'Weather data by Open-Meteo.com (CC BY 4.0).';
/** One request may take this long; the answer goes on without it after that. */
const WEATHER_READ_MS = 6_000;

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

/** WMO weather interpretation codes, as Open-Meteo documents them. */
const WMO: Record<number, string> = {
  0: 'clear sky',
  1: 'mainly clear',
  2: 'partly cloudy',
  3: 'overcast',
  45: 'fog',
  48: 'freezing fog',
  51: 'light drizzle',
  53: 'drizzle',
  55: 'heavy drizzle',
  56: 'freezing drizzle',
  57: 'freezing drizzle',
  61: 'light rain',
  63: 'rain',
  65: 'heavy rain',
  66: 'freezing rain',
  67: 'freezing rain',
  71: 'light snow',
  73: 'snow',
  75: 'heavy snow',
  77: 'snow grains',
  80: 'rain showers',
  81: 'rain showers',
  82: 'heavy rain showers',
  85: 'snow showers',
  86: 'heavy snow showers',
  95: 'thunderstorm',
  96: 'thunderstorm with hail',
  99: 'thunderstorm with hail',
};

export function weatherWords(code: unknown): string {
  return WMO[Number(code)] ?? 'mixed weather';
}

interface Forecast {
  current?: { temperature_2m?: number; weather_code?: number; wind_speed_10m?: number };
  daily?: {
    time?: string[];
    weather_code?: number[];
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
    precipitation_probability_max?: Array<number | null>;
  };
}

const deg = (n: number) =>
  `${new Intl.NumberFormat(APP_LOCALE, { maximumFractionDigits: 0 }).format(n)}°C`;

/** The forecast as the model and the person read it. Pure. */
export function weatherText(placeLabel: string, f: Forecast): string {
  const lines = [`Weather in ${placeLabel} (Open-Meteo, read just now):`];
  const c = f.current;
  if (c && typeof c.temperature_2m === 'number') {
    const wind =
      typeof c.wind_speed_10m === 'number' ? `, wind ${Math.round(c.wind_speed_10m)} km/h` : '';
    lines.push(`- Now: ${deg(c.temperature_2m)}, ${weatherWords(c.weather_code)}${wind}.`);
  }
  const d = f.daily;
  (d?.time ?? []).slice(0, 2).forEach((_day, i) => {
    const lo = d?.temperature_2m_min?.[i];
    const hi = d?.temperature_2m_max?.[i];
    if (typeof lo !== 'number' || typeof hi !== 'number') {
      return;
    }
    const rain = d?.precipitation_probability_max?.[i];
    lines.push(
      `- ${i === 0 ? 'Today' : 'Tomorrow'}: ${deg(lo)} to ${deg(hi)}, ${weatherWords(d?.weather_code?.[i])}${typeof rain === 'number' ? `, ${rain}% chance of rain` : ''}.`
    );
  });
  lines.push(WEATHER_ATTRIBUTION);
  return lines.join('\n');
}

async function getJson(url: string, fetchImpl: typeof fetch): Promise<unknown> {
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(WEATHER_READ_MS) });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return res.json();
}

export interface WeatherRead {
  ok: boolean;
  text: string;
}

/** Find the place, read its forecast and say it. Never throws. */
export async function readWeather(
  place: string | null,
  fetchImpl: typeof fetch = fetch
): Promise<WeatherRead> {
  if (!place) {
    return {
      ok: false,
      text: 'No place was named and none is known for them. Ask which place they mean; do not guess the weather.',
    };
  }
  try {
    const geo = (await getJson(
      `${OPEN_METEO_GEOCODING_URL}?${new URLSearchParams({ name: place, count: '1', language: 'en', format: 'json' })}`,
      fetchImpl
    )) as {
      results?: Array<{ name?: string; country?: string; latitude?: number; longitude?: number }>;
    };
    const hit = geo.results?.[0];
    if (!hit || typeof hit.latitude !== 'number' || typeof hit.longitude !== 'number') {
      return {
        ok: false,
        text: `No place called "${place}" was found for the weather. Ask them to name it another way; do not guess.`,
      };
    }
    const forecast = (await getJson(
      `${OPEN_METEO_FORECAST_URL}?${new URLSearchParams({
        latitude: String(hit.latitude),
        longitude: String(hit.longitude),
        current: 'temperature_2m,weather_code,wind_speed_10m',
        daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
        timezone: 'auto',
        forecast_days: '2',
      })}`,
      fetchImpl
    )) as Forecast;
    const label = [hit.name ?? place, hit.country].filter(Boolean).join(', ');
    return { ok: true, text: weatherText(label, forecast) };
  } catch {
    return {
      ok: false,
      text: 'The weather could not be read just now. Say so; do not give a forecast from memory.',
    };
  }
}
