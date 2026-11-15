/**
 * A picture the server takes: a disc, or a picture in our own public storage.
 * Never anyone else's URL: a bot's picture is shown to everyone it meets.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isOwnPictureUrl, pictureChoiceSchema, pictureUrlFor } from '@/lib/companions/picture';

const BASE = 'https://supabase.orangecat.ch';
const OWN = `${BASE}/storage/v1/object/public/banners/u1/bot-picture_1.webp`;

describe('a bot’s picture, as the server accepts it', () => {
  const before = process.env.NEXT_PUBLIC_SUPABASE_URL;
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = BASE;
  });
  afterEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = before;
  });

  it('takes our own storage, and nothing else', () => {
    expect(isOwnPictureUrl(OWN)).toBe(true);
    expect(isOwnPictureUrl('https://evil.test/storage/v1/object/public/a.png')).toBe(false);
    expect(isOwnPictureUrl(`${BASE}/storage/v1/object/sign/banners/a.png`)).toBe(false);
    expect(isOwnPictureUrl(`${BASE}.evil.test/storage/v1/object/public/a.png`)).toBe(false);
    expect(pictureChoiceSchema.safeParse({ url: OWN }).success).toBe(true);
    expect(pictureChoiceSchema.safeParse({ url: 'https://evil.test/a.png' }).success).toBe(false);
  });

  it('stores a disc on the site’s origin and a picture as it is', () => {
    expect(pictureUrlFor({ disc: 'v-abc' }, 'https://orangecat.ch')).toBe(
      'https://orangecat.ch/api/ai-assistants/avatar?disc=v-abc'
    );
    expect(pictureUrlFor({ url: OWN })).toBe(OWN);
    expect(pictureUrlFor({ shape: 'hex', hue: 'pink' })).toBe(
      '/api/ai-assistants/avatar?disc=legacy-hex-pink'
    );
  });
});
