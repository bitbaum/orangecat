/**
 * Share images small enough for WhatsApp to show.
 *
 * WhatsApp silently drops a link preview's picture when the file is too heavy
 * (around 600 KB in practice; ~300 KB is the safe size every guide gives), and
 * the share then shows a bare URL. Measured 2026-11-18 on a live article: its
 * og:image was the raw 1920px cover upload (949 KB), and the generated card
 * with that cover drawn in was an 894 KB PNG — both over the line, so the
 * article shared to WhatsApp as just its address. Text-only cards (27–72 KB)
 * were fine; a PHOTO is what breaks a PNG card, so photos go out as JPEG.
 */

import { OG_SIZE } from '@/lib/og/branding';

/** Comfortably under the size at which WhatsApp drops a preview picture. */
export const SHARE_IMAGE_MAX_BYTES = 300 * 1024;

const SHARE_JPEG_HEADERS = {
  'Content-Type': 'image/jpeg',
  'Cache-Control': 'public, max-age=3600, s-maxage=3600',
};

async function sharpOf(input: Buffer) {
  const sharp = (await import('sharp')).default;
  return sharp(input, { failOn: 'none' });
}

/** Encode at falling quality until it fits; the last try is returned regardless. */
async function fitJpeg(render: (quality: number) => Promise<Buffer>): Promise<Buffer> {
  let out: Buffer = Buffer.alloc(0);
  for (const quality of [82, 70, 58]) {
    out = await render(quality);
    if (out.length <= SHARE_IMAGE_MAX_BYTES) {
      break;
    }
  }
  return out;
}

/**
 * A photo (any size, any orientation) as a 1200×630 JPEG cropped to the share
 * frame, or null when the bytes are not an image sharp can read.
 */
export async function photoToShareJpeg(input: Buffer): Promise<Buffer | null> {
  try {
    const image = await sharpOf(input);
    return await fitJpeg(quality =>
      image
        .clone()
        .rotate()
        .resize(OG_SIZE.width, OG_SIZE.height, { fit: 'cover', position: 'attention' })
        .jpeg({ quality, mozjpeg: true })
        .toBuffer()
    );
  } catch {
    return null;
  }
}

/**
 * A rendered card (an ImageResponse PNG) re-encoded as JPEG. For cards that
 * carry a photo; on any failure the original PNG response is returned as is.
 */
export async function cardAsShareJpeg(card: Response, background: string): Promise<Response> {
  try {
    const png = Buffer.from(await card.clone().arrayBuffer());
    const image = await sharpOf(png);
    const jpeg = await fitJpeg(quality =>
      image.clone().flatten({ background }).jpeg({ quality, mozjpeg: true }).toBuffer()
    );
    return shareJpegResponse(jpeg);
  } catch {
    return card;
  }
}

export function shareJpegResponse(jpeg: Buffer): Response {
  return new Response(new Uint8Array(jpeg), { headers: SHARE_JPEG_HEADERS });
}
