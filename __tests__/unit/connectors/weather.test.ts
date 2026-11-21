import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  OPEN_METEO_FORECAST_URL,
  OPEN_METEO_GEOCODING_URL,
  WEATHER_ATTRIBUTION,
  asksWeather,
  placeFromZone,
  readWeather,
} from '@/services/connectors/weather';
import { preReadForTurn } from '@/services/connectors/pre-read';

const geo = {
  results: [{ name: 'Zurich', country: 'Switzerland', latitude: 47.37, longitude: 8.55 }],
};
const forecast = {
  current: { temperature_2m: 6.4, weather_code: 3, wind_speed_10m: 11.6 },
  daily: {
    time: ['2026-11-16', '2026-11-17'],
    weather_code: [61, 0],
    temperature_2m_max: [8.2, 9],
    temperature_2m_min: [2.6, 1],
    precipitation_probability_max: [70, 5],
  },
};

function fakeFetch(responses: Record<string, unknown>) {
  return vi.fn(async (url: string) => {
    const key = Object.keys(responses).find(k => url.startsWith(k));
    if (!key) {
      throw new Error(`unexpected ${url}`);
    }
    return { ok: true, status: 200, json: async () => responses[key] } as Response;
  });
}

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

  it('finds the place, reads its forecast and names the source', async () => {
    const f = fakeFetch({ [OPEN_METEO_GEOCODING_URL]: geo, [OPEN_METEO_FORECAST_URL]: forecast });
    const read = await readWeather('Zurich', f as unknown as typeof fetch);
    expect(read.ok).toBe(true);
    expect(read.text).toContain('Weather in Zurich, Switzerland');
    expect(read.text).toContain('Now: 6°C, overcast, wind 12 km/h');
    expect(read.text).toContain('Today: 3°C to 8°C, light rain, 70% chance of rain');
    expect(read.text).toContain('Tomorrow: 1°C to 9°C, clear sky');
    expect(read.text).toContain(WEATHER_ATTRIBUTION);
    expect(String(f.mock.calls[1][0])).toContain('latitude=47.37');
  });

  it('says plainly when it cannot read, and never guesses', async () => {
    const down = vi.fn(async () => {
      throw new Error('timeout');
    });
    expect((await readWeather('Zurich', down as unknown as typeof fetch)).ok).toBe(false);
    const nowhere = fakeFetch({ [OPEN_METEO_GEOCODING_URL]: { results: [] } });
    const read = await readWeather('Xyzzy', nowhere as unknown as typeof fetch);
    expect(read).toMatchObject({ ok: false });
    expect(read.text).toContain('do not guess');
    expect((await readWeather(null)).ok).toBe(false);
  });

  it('is read for a chat turn, with the person’s zone when no place is named', async () => {
    const f = fakeFetch({ [OPEN_METEO_GEOCODING_URL]: geo, [OPEN_METEO_FORECAST_URL]: forecast });
    vi.stubGlobal('fetch', f);
    const read = await preReadForTurn({} as never, 'u1', 'What is the weather like?', {
      zone: 'Europe/Zurich',
    });
    expect(read?.block).toContain('The weather, read just now');
    expect(read?.plain).toContain('Weather in Zurich');
    expect(String(f.mock.calls[0][0])).toContain('name=Zurich');
  });
});
