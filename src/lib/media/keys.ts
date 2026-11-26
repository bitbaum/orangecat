/**
 * Where a public picture lives in the public media bucket, and how to read a
 * Supabase public URL back into a bucket and a path. Pure; safe in the browser.
 *
 * The public media bucket (`fleet-media`, served at MEDIA_PUBLIC_BASE) is
 * shared by the fleet, so every OrangeCat object sits under `orangecat/`.
 * Only the buckets listed here are ever written there. `orangecat-media`, the
 * bucket behind Supabase Storage, also holds private files and never gets a
 * public address; see docs/operations/STORAGE_R2_BACKEND.md.
 */

import { STORAGE_BUCKETS } from '@/config/database-tables';

/**
 * The Supabase buckets whose objects anyone may read by URL. A bucket missing
 * here is never copied, even when the database calls it public (the copy asks
 * both, see backfill.ts), so a private bucket cannot leak by a flag flip.
 */
export const PUBLIC_MEDIA_BUCKETS: readonly string[] = [
  STORAGE_BUCKETS.AVATARS,
  STORAGE_BUCKETS.BANNERS,
  STORAGE_BUCKETS.PROJECT_MEDIA,
  STORAGE_BUCKETS.PROOFS,
];

export const MEDIA_KEY_PREFIX = 'orangecat';

const PUBLIC_SEGMENT = '/storage/v1/object/public/';

export interface PublicObject {
  bucket: string;
  /** The object's name inside its bucket, decoded (as storage keeps it). */
  path: string;
}

export const isPublicMediaBucket = (bucket: string) => PUBLIC_MEDIA_BUCKETS.includes(bucket);

/** A path a public object may have: no way out of its bucket. */
export const isSafeObjectPath = (path: string) =>
  path.length > 0 && !path.startsWith('/') && !path.split('/').some(s => s === '..' || s === '');

/** `orangecat/<bucket>/<path>`, the object's key in the public media bucket. */
export const mediaObjectKey = ({ bucket, path }: PublicObject) =>
  `${MEDIA_KEY_PREFIX}/${bucket}/${path}`;

const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/');

/** The object's direct address under the public base. */
export const directMediaUrl = (base: string, object: PublicObject) =>
  `${base.replace(/\/+$/, '')}/${encodePath(mediaObjectKey(object))}`;

/**
 * The bucket and path of a Supabase public object URL on `supabaseBase`, or
 * null for anything else (another host, a signed URL, a query such as a
 * transform or a download, a private or unknown bucket, a path that climbs out).
 */
export function parsePublicStorageUrl(
  url: string,
  supabaseBase: string | undefined
): PublicObject | null {
  if (!supabaseBase || !url) {
    return null;
  }
  const prefix = `${supabaseBase.replace(/\/+$/, '')}${PUBLIC_SEGMENT}`;
  if (!url.startsWith(prefix)) {
    return null;
  }
  const rest = url.slice(prefix.length);
  if (/[?#]/.test(rest)) {
    return null;
  }
  const slash = rest.indexOf('/');
  if (slash <= 0) {
    return null;
  }
  let path: string;
  try {
    path = decodeURIComponent(rest.slice(slash + 1));
  } catch {
    return null;
  }
  const bucket = rest.slice(0, slash);
  return isPublicMediaBucket(bucket) && isSafeObjectPath(path) ? { bucket, path } : null;
}
