/**
 * A picture arriving through the public API (POST /api/v1/media), stored the
 * way the browser upload (src/services/images/upload.ts) stores one: the public
 * BANNERS bucket under `${userId}/…`, then copied to the public media bucket
 * when one is configured. No new bucket, no new policy, no new cost.
 *
 * The browser shrinks an oversized photo before sending; an API caller gets a
 * plain refusal instead, because re-encoding on the server would need an image
 * library this app does not ship. The type is read from the bytes, never from
 * what the caller says it is.
 */

import { randomUUID } from 'node:crypto';
import { STORAGE_BUCKETS } from '@/config/database-tables';
import { mirrorPublicObject } from '@/lib/media/mirror';
import { storagePublicUrl } from '@/lib/media/public-url';
import type { createAdminClient } from '@/lib/supabase/admin';

type AdminClient = ReturnType<typeof createAdminClient>;

/** The banners bucket's server-side file_size_limit, as in upload.ts. */
export const API_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

const EXT_BY_TYPE = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
} as const;

export type ApiImageType = keyof typeof EXT_BY_TYPE;
export const API_IMAGE_TYPES = Object.keys(EXT_BY_TYPE) as ApiImageType[];

const startsWith = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);

/** What the bytes are, by their magic number; null for anything else (SVG, HTML, PDF…). */
export function sniffImageType(bytes: Uint8Array): ApiImageType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) {
    return 'image/jpeg';
  }
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return 'image/png';
  }
  if (startsWith(bytes, [0x47, 0x49, 0x46, 0x38])) {
    return 'image/gif';
  }
  // RIFF....WEBP
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return 'image/webp';
  }
  return null;
}

export type ApiImageResult =
  | { ok: true; url: string; contentType: ApiImageType; bytes: number }
  | { ok: false; status: 413 | 415 | 422 | 500; message: string };

export async function storeApiImage(
  admin: AdminClient,
  userId: string,
  bytes: Uint8Array,
  declaredType?: string | null
): Promise<ApiImageResult> {
  if (bytes.byteLength === 0) {
    return { ok: false, status: 422, message: 'The image is empty.' };
  }
  if (bytes.byteLength > API_IMAGE_MAX_BYTES) {
    return {
      ok: false,
      status: 413,
      message: `The image is over ${API_IMAGE_MAX_BYTES / 1024 / 1024} MB. Shrink it and send it again.`,
    };
  }
  const contentType = sniffImageType(bytes);
  if (!contentType) {
    return {
      ok: false,
      status: 415,
      message: `Only ${API_IMAGE_TYPES.join(', ')} images are accepted.`,
    };
  }
  const declared = declaredType?.toLowerCase().replace('image/jpg', 'image/jpeg');
  if (declared && declared !== contentType) {
    return {
      ok: false,
      status: 415,
      message: `The bytes are ${contentType} but the request said ${declaredType}.`,
    };
  }

  const bucket = STORAGE_BUCKETS.BANNERS;
  const path = `${userId}/api-${randomUUID()}.${EXT_BY_TYPE[contentType]}`;
  const { error } = await admin.storage
    .from(bucket)
    .upload(path, bytes, { contentType, upsert: false });
  if (error) {
    return { ok: false, status: 500, message: 'The image could not be stored.' };
  }
  const mirrored = await mirrorPublicObject(
    { bucket, path, bytes, contentType },
    { storage: admin.storage }
  );
  return {
    ok: true,
    url: mirrored ?? storagePublicUrl(admin, bucket, path),
    contentType,
    bytes: bytes.byteLength,
  };
}
