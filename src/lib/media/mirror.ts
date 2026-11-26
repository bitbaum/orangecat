/**
 * Copy one public picture into the public media bucket and return the address
 * to store for it. Server only.
 *
 * Called right after an upload (the server's own, or the browser's through
 * POST /api/media/mirror), and by the background copy for everything older.
 * Unconfigured, a private bucket, or any failure: the Supabase address, as
 * before. A failed copy never fails the upload.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { logger } from '@/utils/logger';
import { mediaBucket, mediaBucketConfig, type MediaBucket } from './bucket';
import { noteMediaObject } from './direct-index';
import {
  directMediaUrl,
  isPublicMediaBucket,
  isSafeObjectPath,
  mediaObjectKey,
  type PublicObject,
} from './keys';

export interface MirrorInput extends PublicObject {
  /** The bytes, when the caller has them; otherwise they are read from storage. */
  bytes?: Uint8Array;
  contentType?: string;
}

export interface MirrorDeps {
  storage: SupabaseClient['storage'];
  bucket?: MediaBucket | null;
  publicBase?: string | null;
}

/** Read an object's bytes from Supabase storage, or null. */
export async function readStorageObject(
  storage: SupabaseClient['storage'],
  { bucket, path }: PublicObject
): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  const { data: blob, error } = await storage.from(bucket).download(path);
  if (error || !blob) {
    return null;
  }
  return {
    bytes: new Uint8Array(await blob.arrayBuffer()),
    contentType: blob.type || 'application/octet-stream',
  };
}

/**
 * Copy the object and return its direct address, or null when it was not
 * copied (unconfigured, not a public bucket, unreadable, or the put failed).
 */
export async function mirrorPublicObject(
  input: MirrorInput,
  {
    storage,
    bucket = mediaBucket(),
    publicBase = mediaBucketConfig()?.publicBase ?? null,
  }: MirrorDeps
): Promise<string | null> {
  if (!bucket || !publicBase) {
    return null;
  }
  if (!isPublicMediaBucket(input.bucket) || !isSafeObjectPath(input.path)) {
    return null;
  }
  const object = { bucket: input.bucket, path: input.path };
  try {
    const read = input.bytes
      ? { bytes: input.bytes, contentType: input.contentType || 'application/octet-stream' }
      : await readStorageObject(storage, object);
    if (!read) {
      return null;
    }
    const key = mediaObjectKey(object);
    await bucket.put(key, read.bytes, read.contentType);
    noteMediaObject(key, read.bytes.byteLength);
    return directMediaUrl(publicBase, object);
  } catch (error) {
    logger.warn(
      'Could not copy a picture to the public media bucket',
      { bucket: input.bucket, error: error instanceof Error ? error.message : String(error) },
      'Media'
    );
    return null;
  }
}
