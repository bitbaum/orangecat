/**
 * THE public picture URL. Every address of a picture in a public bucket is
 * built, or passed, through here.
 *
 * With MEDIA_PUBLIC_BASE set at build and the object known to be in the
 * public media bucket (direct-index.ts, filled on the server only), the
 * answer is its direct R2 address on that base, so the bytes never pass
 * through the app box. Otherwise it is the Supabase address, exactly as
 * before. Unset, nothing changes. In the browser the index is empty, so a
 * client component gets the Supabase address and next/image's loader
 * (image-loader.ts) takes it from there.
 */

import { mediaIndexHas } from './direct-index';
import { directMediaUrl, mediaObjectKey, parsePublicStorageUrl } from './keys';

export interface MediaUrlEnv {
  MEDIA_PUBLIC_BASE?: string;
  NEXT_PUBLIC_SUPABASE_URL?: string;
}

// The base as the BUILD saw it: next.config.js copies MEDIA_PUBLIC_BASE into
// NEXT_PUBLIC_MEDIA_PUBLIC_BASE and switches next/image's loader on the same
// value, so a direct address is never handed out to a loader that would send
// it to the optimizer (which does not allow that host).
const processEnv = (): MediaUrlEnv => ({
  MEDIA_PUBLIC_BASE: process.env.NEXT_PUBLIC_MEDIA_PUBLIC_BASE,
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
});

/** The public media base (an https origin, no trailing slash), or null when unset. */
export function mediaPublicBase(env: MediaUrlEnv = processEnv()): string | null {
  const raw = env.MEDIA_PUBLIC_BASE?.trim();
  if (!raw) {
    return null;
  }
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' ? raw.replace(/\/+$/, '') : null;
  } catch {
    return null;
  }
}

/**
 * The address to show for a public picture, given its Supabase public URL
 * (from getPublicUrl, or as stored in a row). Anything that is not such a URL
 * comes back unchanged.
 */
export function publicMediaUrl(
  supabaseUrl: string,
  {
    env = processEnv(),
    has = mediaIndexHas,
  }: { env?: MediaUrlEnv; has?: (key: string) => boolean } = {}
): string {
  const base = mediaPublicBase(env);
  if (!base) {
    return supabaseUrl;
  }
  const object = parsePublicStorageUrl(supabaseUrl, env.NEXT_PUBLIC_SUPABASE_URL);
  return object && has(mediaObjectKey(object)) ? directMediaUrl(base, object) : supabaseUrl;
}

/** The part of a Supabase client this needs; any client (browser, server, admin) has it. */
export interface PublicUrlClient {
  storage: {
    from(bucket: string): { getPublicUrl(path: string): { data: { publicUrl: string } } };
  };
}

/** getPublicUrl, through publicMediaUrl. */
export function storagePublicUrl(client: PublicUrlClient, bucket: string, path: string): string {
  return publicMediaUrl(client.storage.from(bucket).getPublicUrl(path).data.publicUrl);
}
