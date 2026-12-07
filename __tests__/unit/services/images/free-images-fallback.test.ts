/**
 * 2026-11-18: Openverse answered 403 to every request from the production box
 * (an IP block — the same query from a home connection answered 200), so the
 * article image picker said "not answering, try again in a minute" forever.
 * These pin the fallback to Wikimedia Commons and its public-domain-only rule.
 */
import { POST } from '@/app/api/ai/images/suggest/route';
import { searchFreeImages } from '@/services/images/free-images';
import {
  commonsPagesToImages,
  commonsThumbAt,
  isNoAttributionLicense,
} from '@/services/images/wikimedia-commons';

vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

vi.mock('@/lib/api/withAuth', () => ({
  withAuth:
    (handler: (req: unknown) => Promise<unknown>) =>
    (req: unknown): Promise<unknown> =>
      handler(Object.assign(req as object, { user: { id: 'u1' }, supabase: {} })),
}));

vi.mock('@/lib/rate-limit', () => ({
  rateLimitWriteAsync: async () => ({ success: true }),
  createRateLimitResponse: () => ({ status: 429 }),
}));

vi.mock('@/lib/api/standardResponse', () => ({
  apiSuccess: (data: unknown) => ({ status: 200, data }),
  apiBadRequest: (error: string) => ({ status: 400, error }),
  apiInternalError: (error: string) => ({ status: 500, error }),
  apiServiceUnavailable: (error: string) => ({ status: 503, code: 'SERVICE_UNAVAILABLE', error }),
}));

vi.mock('@/services/images/image-suggest', () => ({
  suggestImageQueries: async () => ['castle'],
}));

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

const meta = (license: string, short: string) => ({
  License: { value: license },
  LicenseShortName: { value: short },
  Artist: { value: '<a href="//commons.wikimedia.org/wiki/User:X">Jane <b>Doe</b></a>' },
});

const COMMONS_ANSWER = {
  query: {
    pages: [
      {
        pageid: 1,
        title: 'File:Old castle.jpg',
        imageinfo: [
          {
            url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Old_castle.jpg',
            thumburl:
              'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Old_castle.jpg/1920px-Old_castle.jpg',
            descriptionurl: 'https://commons.wikimedia.org/wiki/File:Old_castle.jpg',
            extmetadata: meta('pd', 'Public domain'),
          },
        ],
      },
      {
        pageid: 2,
        title: 'File:Needs credit.jpg',
        imageinfo: [
          {
            url: 'https://upload.wikimedia.org/x/Needs_credit.jpg',
            extmetadata: meta('cc-by-sa-4.0', 'CC BY-SA 4.0'),
          },
        ],
      },
    ],
  },
};

describe('isNoAttributionLicense', () => {
  it('accepts public domain and CC0 only', () => {
    expect(isNoAttributionLicense(meta('pd', 'Public domain'))).toBe(true);
    expect(isNoAttributionLicense(meta('cc0', 'CC0'))).toBe(true);
    expect(isNoAttributionLicense(meta('pd-usgov', 'Public domain'))).toBe(true);
    expect(isNoAttributionLicense(meta('cc-by-4.0', 'CC BY 4.0'))).toBe(false);
    expect(isNoAttributionLicense(meta('cc-by-sa-3.0', 'CC BY-SA 3.0'))).toBe(false);
    expect(isNoAttributionLicense(undefined)).toBe(false);
  });
});

describe('commonsPagesToImages', () => {
  it('keeps only no-attribution files and maps them to stock images', () => {
    const images = commonsPagesToImages(COMMONS_ANSWER.query.pages);
    expect(images).toHaveLength(1);
    expect(images[0]).toMatchObject({
      id: 'commons-1',
      title: 'Old castle',
      creator: 'Jane Doe',
      fullUrl: expect.stringContaining('/1920px-Old_castle.jpg'),
      thumbUrl: expect.stringContaining('/330px-Old_castle.jpg'),
      sourceUrl: 'https://commons.wikimedia.org/wiki/File:Old_castle.jpg',
    });
  });

  it('leaves a small original (no width step in the URL) as is', () => {
    const url = 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Small.jpg';
    expect(commonsThumbAt(url, 330)).toBe(url);
  });
});

describe('searchFreeImages', () => {
  it('falls back to Commons when Openverse refuses the server (403)', async () => {
    fetchMock
      .mockResolvedValueOnce(json(403, { detail: 'Forbidden' }))
      .mockResolvedValueOnce(json(200, COMMONS_ANSWER));
    const images = await searchFreeImages('castle');
    expect(images.map(i => i.id)).toEqual(['commons-1']);
    expect(String(fetchMock.mock.calls[1][0])).toContain('commons.wikimedia.org');
  });

  it('does not call Commons when Openverse answered', async () => {
    fetchMock.mockResolvedValueOnce(
      json(200, { results: [{ id: 'a', url: 'https://x/a.jpg', thumbnail: 'https://x/t.jpg' }] })
    );
    await searchFreeImages('castle');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('POST /api/ai/images/suggest with Openverse blocked', () => {
  it('answers 200 with Commons images instead of "try again in a minute"', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      String(url).includes('openverse')
        ? json(403, { detail: 'Forbidden' })
        : json(200, COMMONS_ANSWER)
    );
    const res = (await POST({ json: async () => ({ query: 'castle' }) } as never)) as unknown as {
      status: number;
      data: { images: Array<{ id: string }> };
    };
    expect(res.status).toBe(200);
    expect(res.data.images.map(i => i.id)).toEqual(['commons-1']);
  });
});
