import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MET_FORECAST_URL,
  NOMINATIM_SEARCH_URL,
  WEATHER_ATTRIBUTION,
  WEATHER_USER_AGENT,
  asksWeather,
  placeFromZone,
  readWeather,
  resetWeatherCache,
  weatherWords,
} from '@/services/connectors/weather';
import { preReadForTurn } from '@/services/connectors/pre-read';
// A real answer from MET Norway for Zurich, 2026-11-26 17:00 UTC, cut to 40 hours.
import metZurich from './met-zurich.fixture.json';

const nominatim = [
  { name: 'Zürich', lat: '47.3744489', lon: '8.5410422', address: { country: 'Switzerland' } },
];

function fakeFetch(responses: Record<string, unknown>) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    const key = Object.keys(responses).find(k => url.startsWith(k));
    if (!key) {
      throw new Error(`unexpected ${url}`);
    }
    void init;
    return {
      ok: true,
      status: 200,
      headers: new Headers({ expires: new Date(Date.now() + 60_000).toUTCString() }),
      json: async () => responses[key],
    } as unknown as Response;
  });
}

beforeEach(() => resetWeatherCache());
afterEach(() => vi.unstubAllGlobals());

describe('the weather is read, not remembered', () => {
  it('knows an ask and the place it names', () => {
    expect(asksWeather('What is the weather in Zurich today?')).toEqual({ place: 'Zurich' });
    expect(asksWeather('Every morning at 8, send me the weather in Zurich.')).toEqual({
      place: 'Zurich',
    });
    expect(asksWeather('Wie ist das Wetter in Bern?')).toEqual({ place: 'Bern' });
    expect(asksWeather('weather for tomorrow')).toEqual({ place: null });
    expect(asksWeather('What is on my calendar?')).toBeNull();
    expect(placeFromZone('Europe/Zurich')).toBe('Zurich');
    expect(placeFromZone('America/New_York')).toBe('New York');
    expect(placeFromZone('UTC')).toBeNull();
  });

  it('says MET symbol codes in words, thunder and MET’s kept misspellings included', () => {
    expect(weatherWords('partlycloudy_night')).toBe('partly cloudy');
    expect(weatherWords('lightrainshowersandthunder_day')).toBe('light rain showers and thunder');
    expect(weatherWords('lightssleetshowersandthunder')).toBe('light sleet showers and thunder');
    expect(weatherWords('nonsense')).toBe('mixed weather');
  });

  it('finds the place, reads a real MET forecast in their zone and names the source', async () => {
    const f = fakeFetch({ [NOMINATIM_SEARCH_URL]: nominatim, [MET_FORECAST_URL]: metZurich });
    const read = await readWeather('Zurich', f as unknown as typeof fetch, 'Europe/Zurich');
    expect(read.ok).toBe(true);
    expect(read.text).toContain('Weather in Zürich, Switzerland (MET Norway, read just now)');
    expect(read.text).toContain('Now: 0°C, partly cloudy, wind 5 km/h.');
    expect(read.text).toContain('Today: -1°C to 0°C, partly cloudy, dry.');
    expect(read.text).toContain('Tomorrow: -2°C to 2°C, mainly clear, dry.');
    expect(read.text).not.toContain('-0°C');
    expect(read.text).toContain(WEATHER_ATTRIBUTION);
  });

  it('follows the services’ rules: who is asking, 4 decimals, and no repeat before Expires', async () => {
    const f = fakeFetch({ [NOMINATIM_SEARCH_URL]: nominatim, [MET_FORECAST_URL]: metZurich });
    await readWeather('Zurich', f as unknown as typeof fetch, 'Europe/Zurich');
    await readWeather('zurich', f as unknown as typeof fetch, 'Europe/Zurich');
    expect(f).toHaveBeenCalledTimes(2);
    const [geoUrl, geoInit] = f.mock.calls[0];
    const [metUrl, metInit] = f.mock.calls[1];
    expect(String(geoUrl)).toContain('q=Zurich');
    expect(String(metUrl)).toContain('lat=47.3744&lon=8.5410');
    for (const init of [geoInit, metInit]) {
      expect((init?.headers as Record<string, string>)['User-Agent']).toBe(WEATHER_USER_AGENT);
    }
  });

  it('says plainly when it cannot read, and never guesses', async () => {
    const down = vi.fn(async () => {
      throw new Error('timeout');
    });
    expect((await readWeather('Zurich', down as unknown as typeof fetch)).ok).toBe(false);
    const nowhere = fakeFetch({ [NOMINATIM_SEARCH_URL]: [] });
    const read = await readWeather('Xyzzy', nowhere as unknown as typeof fetch);
    expect(read).toMatchObject({ ok: false });
    expect(read.text).toContain('do not guess');
    expect((await readWeather(null)).ok).toBe(false);
  });

  it('is read for a chat turn, with the person’s zone when no place is named', async () => {
    const f = fakeFetch({ [NOMINATIM_SEARCH_URL]: nominatim, [MET_FORECAST_URL]: metZurich });
    vi.stubGlobal('fetch', f);
    const read = await preReadForTurn({} as never, 'u1', 'What is the weather like?', {
      zone: 'Europe/Zurich',
    });
    expect(read?.block).toContain('The weather, read just now');
    expect(read?.plain).toContain('Weather in Zürich');
    expect(String(f.mock.calls[0][0])).toContain('q=Zurich');
  });
});
