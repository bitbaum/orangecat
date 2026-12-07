/**
 * The long-read card (articles, blog posts) through the real renderer: with a
 * cover and without, with a face and without, it comes out at 1200×630 — a PNG
 * when typographic, a JPEG small enough for WhatsApp when it carries a photo.
 * The dek is cut on a word, and long headlines shrink.
 */

import { clipDek, contentCardResponse, contentTitleSize } from '@/lib/og/content-card';
import { SHARE_IMAGE_MAX_BYTES } from '@/lib/og/share-photo';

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

  const render = (pictures: { cover: string | null; bylineFace: string | null }) =>
    contentCardResponse({
      kicker: 'Article',
      title: 'Scythia: notes toward a network state',
      dek: 'An experiment I want to try one day. A modern network state.',
      meta: ['4 min read', 'November 14, 2026'],
      bylineName: 'Cato',
      ...pictures,
    });

  it('draws a typographic card as a 1200×630 PNG', async () => {
    const response = await render({ cover: null, bylineFace: null });
    expect(response.headers.get('content-type')).toBe('image/png');
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(pngSize(bytes)).toEqual({ width: 1200, height: 630 });
  }, 30000);

  // A photo made the PNG card 894 KB and WhatsApp showed a bare URL
  // (2026-11-18): a card with a cover goes out as a JPEG under the limit.
  it('draws a card with a photo cover as a 1200×630 JPEG small enough to share', async () => {
    const sharp = (await import('sharp')).default;
    const noisy = await sharp(
      Buffer.from(Array.from({ length: 800 * 600 * 3 }, () => Math.floor(Math.random() * 256))),
      {
        raw: { width: 800, height: 600, channels: 3 },
      }
    )
      .jpeg({ quality: 95 })
      .toBuffer();
    const cover = `data:image/jpeg;base64,${noisy.toString('base64')}`;
    const response = await render({ cover, bylineFace: PIXEL });
    expect(response.headers.get('content-type')).toBe('image/jpeg');
    const bytes = Buffer.from(await response.arrayBuffer());
    const meta = await sharp(bytes).metadata();
    expect({ format: meta.format, width: meta.width, height: meta.height }).toEqual({
      format: 'jpeg',
      width: 1200,
      height: 630,
    });
    expect(bytes.length).toBeLessThanOrEqual(SHARE_IMAGE_MAX_BYTES);
  }, 30000);
});
