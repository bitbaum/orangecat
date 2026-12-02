/**
 * An article's cover, made ready for its share card.
 *
 * The cover is a URL the writer chose (an upload on our storage, an Openverse
 * photo on any host, a pasted link), so the server fetches it the safe way:
 * public addresses only (pinned lookup), a size cap, a short timeout. sharp
 * crops it to the card's picture panel and re-encodes it as JPEG, because the
 * card renderer reads PNG/JPEG and uploads are usually WebP. Anything that
 * fails gives `null`, and the card is drawn without a picture — a share must
 * never break on a picture.
 */

import sharp from 'sharp';
import { pinnedGetBytes } from '@/lib/security/pinned-get';
import { logger } from '@/utils/logger';

const MAX_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 4000;

export async function coverForCard(
  url: string | undefined,
  size: { width: number; height: number }
): Promise<string | null> {
  if (!url || !/^https:\/\//i.test(url)) {
    return null;
  }
  try {
    const answer = await pinnedGetBytes(url, {
      timeoutMs: TIMEOUT_MS,
      maxBytes: MAX_BYTES,
      accept: 'image/*',
      userAgent: 'OrangeCat share card',
    });
    if (answer.status !== 200 || !answer.contentType.startsWith('image/')) {
      return null;
    }
    const jpeg = await sharp(answer.body, { animated: false })
      .resize(size.width, size.height, { fit: 'cover', position: 'attention' })
      .jpeg({ quality: 82 })
      .toBuffer();
    return `data:image/jpeg;base64,${jpeg.toString('base64')}`;
  } catch (err) {
    logger.info('og cover skipped', { reason: String(err) }, 'OG');
    return null;
  }
}
