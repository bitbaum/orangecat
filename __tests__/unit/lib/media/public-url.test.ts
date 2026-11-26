import { afterEach, describe, expect, it } from 'vitest';
import {
  mediaIndexHas,
  noteMediaObject,
  replaceMediaIndex,
  resetMediaIndex,
} from '@/lib/media/direct-index';
import {
  directMediaUrl,
  mediaObjectKey,
  parsePublicStorageUrl,
  PUBLIC_MEDIA_BUCKETS,
} from '@/lib/media/keys';
import { mediaPublicBase, publicMediaUrl, storagePublicUrl } from '@/lib/media/public-url';
import { mediaImageSrc } from '@/lib/media/image-loader';
import { isOwnPictureUrl } from '@/lib/companions/picture';

const SUPABASE = 'https://supabase.orangecat.ch';
const BASE = 'https://media.orangecat.ch';
const env = { MEDIA_PUBLIC_BASE: BASE, NEXT_PUBLIC_SUPABASE_URL: SUPABASE };
const avatarUrl = `${SUPABASE}/storage/v1/object/public/avatars/u1/avatar_1.webp`;
const always = () => true;
const never = () => false;

afterEach(() => resetMediaIndex());

describe('parsePublicStorageUrl', () => {
  it('reads the bucket and the decoded path of a public object', () => {
    expect(parsePublicStorageUrl(avatarUrl, SUPABASE)).toEqual({
      bucket: 'avatars',
      path: 'u1/avatar_1.webp',
    });
    expect(
      parsePublicStorageUrl(`${SUPABASE}/storage/v1/object/public/banners/u1/a%20b.png`, SUPABASE)
    ).toEqual({ bucket: 'banners', path: 'u1/a b.png' });
  });

  it('refuses private buckets, other hosts, queries and paths that climb out', () => {
    const at = (rest: string) => `${SUPABASE}/storage/v1/object/public/${rest}`;
    expect(parsePublicStorageUrl(at('message-attachments/u1/x.png'), SUPABASE)).toBeNull();
    expect(parsePublicStorageUrl(at('documents/u1/cat/x.png'), SUPABASE)).toBeNull();
    expect(parsePublicStorageUrl(at('avatars/u1/x.png?width=40'), SUPABASE)).toBeNull();
    expect(parsePublicStorageUrl(at('avatars/../documents/x.png'), SUPABASE)).toBeNull();
    expect(parsePublicStorageUrl(at('avatars/u1/%2e%2e/x.png'), SUPABASE)).toBeNull();
    expect(
      parsePublicStorageUrl('https://evil.example/storage/v1/object/public/avatars/x', SUPABASE)
    ).toBeNull();
    expect(
      parsePublicStorageUrl(`${SUPABASE}/storage/v1/object/sign/avatars/x.png`, SUPABASE)
    ).toBeNull();
    expect(parsePublicStorageUrl(avatarUrl, undefined)).toBeNull();
  });

  it('never declares a private bucket public', () => {
    expect(PUBLIC_MEDIA_BUCKETS).not.toContain('message-attachments');
    expect(PUBLIC_MEDIA_BUCKETS).not.toContain('documents');
  });
});

describe('publicMediaUrl', () => {
  it('is the Supabase address, unchanged, while no base is set', () => {
    expect(
      publicMediaUrl(avatarUrl, { env: { NEXT_PUBLIC_SUPABASE_URL: SUPABASE }, has: always })
    ).toBe(avatarUrl);
    expect(publicMediaUrl(avatarUrl, { env: { ...env, MEDIA_PUBLIC_BASE: '' }, has: always })).toBe(
      avatarUrl
    );
  });

  it('is the direct address only for an object known to be copied', () => {
    expect(publicMediaUrl(avatarUrl, { env, has: never })).toBe(avatarUrl);
    expect(publicMediaUrl(avatarUrl, { env, has: always })).toBe(
      `${BASE}/orangecat/avatars/u1/avatar_1.webp`
    );
  });

  it('reads the shared index by default: own writes and listings count', () => {
    expect(publicMediaUrl(avatarUrl, { env })).toBe(avatarUrl);
    noteMediaObject('orangecat/avatars/u1/avatar_1.webp', 10);
    expect(publicMediaUrl(avatarUrl, { env })).toBe(`${BASE}/orangecat/avatars/u1/avatar_1.webp`);
  });

  it('leaves anything that is not a public picture alone', () => {
    const other = 'https://images.unsplash.com/photo-1';
    expect(publicMediaUrl(other, { env, has: always })).toBe(other);
    const priv = `${SUPABASE}/storage/v1/object/public/message-attachments/a/b.png`;
    expect(publicMediaUrl(priv, { env, has: always })).toBe(priv);
  });

  it('accepts only an https base', () => {
    expect(mediaPublicBase({ MEDIA_PUBLIC_BASE: 'http://media.example' })).toBeNull();
    expect(mediaPublicBase({ MEDIA_PUBLIC_BASE: `${BASE}/` })).toBe(BASE);
    expect(mediaPublicBase({ MEDIA_PUBLIC_BASE: 'not a url' })).toBeNull();
  });

  it('storagePublicUrl goes through getPublicUrl, so unset means the same URL as before', () => {
    const client = {
      storage: {
        from: (bucket: string) => ({
          getPublicUrl: (path: string) => ({
            data: { publicUrl: `${SUPABASE}/storage/v1/object/public/${bucket}/${path}` },
          }),
        }),
      },
    };
    expect(storagePublicUrl(client, 'project-media', 'p/1.jpg')).toBe(
      `${SUPABASE}/storage/v1/object/public/project-media/p/1.jpg`
    );
  });
});

describe('keys', () => {
  it('puts every object under orangecat/<bucket>/ and encodes its address', () => {
    const object = { bucket: 'banners', path: 'u1/a b#1.png' };
    expect(mediaObjectKey(object)).toBe('orangecat/banners/u1/a b#1.png');
    expect(directMediaUrl(`${BASE}/`, object)).toBe(`${BASE}/orangecat/banners/u1/a%20b%231.png`);
  });
});

describe('direct index', () => {
  it('a listing replaces what was listed before but keeps writes made since it began', () => {
    replaceMediaIndex([['orangecat/avatars/old.png', 1]], 0, 0);
    noteMediaObject('orangecat/avatars/new.png', 2, 100);
    replaceMediaIndex([['orangecat/avatars/listed.png', 3]], 50, 200);
    expect(mediaIndexHas('orangecat/avatars/old.png')).toBe(false);
    expect(mediaIndexHas('orangecat/avatars/new.png')).toBe(true);
    expect(mediaIndexHas('orangecat/avatars/listed.png')).toBe(true);
  });
});

describe('image loader', () => {
  const opts = { base: BASE, supabase: SUPABASE };

  it('draws a picture on the public base as it is', () => {
    const src = `${BASE}/orangecat/avatars/u1/a.webp`;
    expect(mediaImageSrc({ src, width: 640 }, opts)).toBe(src);
  });

  it('sends a Supabase public picture to the redirect route with the optimizer query', () => {
    expect(mediaImageSrc({ src: avatarUrl, width: 640, quality: 75 }, opts)).toBe(
      `/api/media/object?url=${encodeURIComponent(avatarUrl)}&w=640&q=75`
    );
  });

  it('leaves everything else to the default optimizer', () => {
    const src = 'https://images.unsplash.com/photo-1';
    expect(mediaImageSrc({ src, width: 640 }, opts)).toBe(
      `/_next/image?url=${encodeURIComponent(src)}&w=640&q=75`
    );
    expect(mediaImageSrc({ src: avatarUrl, width: 640 }, { base: '', supabase: SUPABASE })).toBe(
      `/_next/image?url=${encodeURIComponent(avatarUrl)}&w=640&q=75`
    );
  });
});

describe('companion pictures', () => {
  it('still accepts our Supabase public URLs', () => {
    const before = process.env.NEXT_PUBLIC_SUPABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE;
    try {
      expect(isOwnPictureUrl(avatarUrl)).toBe(true);
      expect(isOwnPictureUrl('https://evil.example/x.png')).toBe(false);
    } finally {
      process.env.NEXT_PUBLIC_SUPABASE_URL = before;
    }
  });
});
