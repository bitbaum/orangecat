/**
 * The long-read card (articles, blog posts) through the real renderer: with a
 * cover and without, with a face and without, it comes out as a 1200×630 PNG.
 * The dek is cut on a word, and long headlines shrink.
 */

import { clipDek, contentCardResponse, contentTitleSize } from '@/lib/og/content-card';

function pngSize(bytes: Uint8Array): { width: number; height: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

describe('clipDek', () => {
  it('keeps a short dek and cuts a long one on a word', () => {
    expect(clipDek('  Two   lines. ')).toBe('Two lines.');
    const long = 'word '.repeat(60);
    const cut = clipDek(long, 40);
    expect(cut.length).toBeLessThanOrEqual(40);
    expect(cut).toMatch(/word…$/);
    expect(clipDek(null)).toBe('');
  });
});

describe('contentTitleSize', () => {
  it('shrinks long titles, more beside a cover', () => {
    expect(contentTitleSize('Short', false)).toBe(64);
    expect(contentTitleSize('x'.repeat(80), false)).toBe(48);
    expect(contentTitleSize('Short', true)).toBe(56);
    expect(contentTitleSize('x'.repeat(80), true)).toBe(40);
  });
});

describe('contentCardResponse, rendered', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ['typographic, initial for a face', { cover: null, bylineFace: null }],
    ['with a cover and a face', { cover: PIXEL, bylineFace: PIXEL }],
  ])(
    'draws %s as a 1200×630 PNG',
    async (_label, pictures) => {
      const response = contentCardResponse({
        kicker: 'Article',
        title: 'Scythia: notes toward a network state',
        dek: 'An experiment I want to try one day. A modern network state.',
        meta: ['4 min read', 'November 14, 2026'],
        bylineName: 'Cato',
        ...pictures,
      });
      expect(response.headers.get('content-type')).toBe('image/png');
      const bytes = new Uint8Array(await response.arrayBuffer());
      expect(pngSize(bytes)).toEqual({ width: 1200, height: 630 });
    },
    30000
  );
});
