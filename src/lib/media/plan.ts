/**
 * The decisions of the background copy (backfill.ts), apart from its I/O so
 * they can be tested on their own: what to copy, what to remove, how long to
 * rest.
 */

import {
  isPublicMediaBucket,
  isSafeObjectPath,
  MEDIA_KEY_PREFIX,
  mediaObjectKey,
  type PublicObject,
} from './keys';

export interface SourceObject {
  bucket_id: string;
  name: string;
  /** Bytes as storage recorded them; -1 when unknown. */
  size: number;
  mimetype: string | null;
}

// Storage writes this marker into "folders" made in its dashboard; it is no picture.
const PLACEHOLDER = '.emptyFolderPlaceholder';

/**
 * Which listed objects to copy: those of a declared public bucket that the
 * media bucket lacks, or holds at another size (the object was replaced).
 */
export function planCopy(
  listed: SourceObject[],
  heldSize: (key: string) => number | undefined
): Array<PublicObject & { size: number; contentType: string | null }> {
  const out: Array<PublicObject & { size: number; contentType: string | null }> = [];
  for (const row of listed) {
    const object = { bucket: row.bucket_id, path: row.name };
    if (!isPublicMediaBucket(object.bucket) || !isSafeObjectPath(object.path)) {
      continue;
    }
    if (object.path.split('/').pop() === PLACEHOLDER) {
      continue;
    }
    const held = heldSize(mediaObjectKey(object));
    if (held !== undefined && (row.size < 0 || held === row.size)) {
      continue;
    }
    out.push({ ...object, size: row.size, contentType: row.mimetype });
  }
  return out;
}

/**
 * Which keys to remove after a COMPLETE scan: those the bucket held when the
 * run began, under a declared public bucket, whose original the scan did not
 * see. Keys written after the run began are not in `heldAtStart`, so an upload
 * made mid-run is never taken for a deletion. If that would remove more than a
 * tenth of what is held (and more than a few), nothing is removed: an empty or
 * broken listing must not empty the bucket.
 */
export function planRemoval(heldAtStart: Array<[string, number]>, seen: Set<string>): string[] {
  const gone = heldAtStart
    .map(([key]) => key)
    .filter(key => {
      const bucket = key.split('/')[1] ?? '';
      return (
        key.startsWith(`${MEDIA_KEY_PREFIX}/`) && isPublicMediaBucket(bucket) && !seen.has(key)
      );
    });
  const ceiling = Math.max(10, Math.floor(heldAtStart.length / 10));
  return gone.length > ceiling ? [] : gone;
}

/** How long to rest after copying `bytes`, to stay near `kbps`. */
export const restAfter = (bytes: number, kbps: number) =>
  Math.max(250, Math.round((bytes / (Math.max(1, kbps) * 1024)) * 1000));
