/**
 * WhatsApp drops a link preview's picture when the file is too heavy and shows
 * a bare URL — a 949 KB raw cover did exactly that on 2026-11-18. Any photo
 * leaves as a 1200×630 JPEG under the limit.
 */
import sharp from 'sharp';
import { photoToShareJpeg, SHARE_IMAGE_MAX_BYTES } from '@/lib/og/share-photo';

async function noisyPhoto(width: number, height: number): Promise<Buffer> {
  const pixels = Buffer.from(
    Array.from({ length: width * height * 3 }, () => Math.floor(Math.random() * 256))
  );
  return sharp(pixels, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 95 })
    .toBuffer();
}

describe('photoToShareJpeg', () => {
  it('turns a heavy photo into a 1200×630 JPEG under the share limit', async () => {
    const heavy = await noisyPhoto(1920, 1277);
    expect(heavy.length).toBeGreaterThan(SHARE_IMAGE_MAX_BYTES);
    const out = await photoToShareJpeg(heavy);
    expect(out).not.toBeNull();
    const meta = await sharp(out!).metadata();
    expect({ format: meta.format, width: meta.width, height: meta.height }).toEqual({
      format: 'jpeg',
      width: 1200,
      height: 630,
    });
    expect(out!.length).toBeLessThanOrEqual(SHARE_IMAGE_MAX_BYTES);
  }, 30000);

  it('returns null for bytes that are not an image', async () => {
    expect(await photoToShareJpeg(Buffer.from('not an image'))).toBeNull();
  });
});
