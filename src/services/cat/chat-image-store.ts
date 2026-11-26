/**
 * Where a photo attached in the Cat chat lives after the turn.
 *
 * PRIVATE (`documents` bucket, `<user-id>/cat/<uuid>.<ext>`): a chat photo is
 * often a screenshot the person never meant to publish, so it is served only
 * to its owner, through /api/cat/attachments. It becomes public only when it
 * is PUT on something public — `publishChatImage` copies it to the public
 * bucket when the Cat drafts a listing from it.
 *
 * Before this, the pixels reached the model and went nowhere: the thread
 * showed a file name and the Cat could not put the photo on the product it
 * had just drafted from it.
 */

import { randomUUID } from 'crypto';
import { getAdminClient } from '@/lib/supabase/admin';
import { STORAGE_BUCKETS } from '@/config/database-tables';
import { mirrorPublicObject } from '@/lib/media/mirror';
import { storagePublicUrl } from '@/lib/media/public-url';
import { logger } from '@/utils/logger';
import type { ChatImage } from './chat-images';

const PRIVATE_BUCKET = STORAGE_BUCKETS.DOCUMENTS;
const PUBLIC_BUCKET = STORAGE_BUCKETS.BANNERS;
const DATA_URL = /^data:(image\/(png|jpeg|webp|gif));base64,(.+)$/;
const EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

/** A path is the owner's when its first segment is their id — nothing else. */
export function isOwnChatImagePath(path: string, userId: string): boolean {
  return (
    path.startsWith(`${userId}/cat/`) &&
    !path.includes('..') &&
    /^[\w-]+\/cat\/[\w-]+\.\w+$/.test(path)
  );
}

/**
 * Store each photo; returns its private path, or null where storing failed.
 * A failure never fails the turn — the model already has the pixels.
 */
export async function storeChatImages(
  userId: string,
  images: ChatImage[]
): Promise<Array<string | null>> {
  const admin = getAdminClient();
  return Promise.all(
    images.map(async img => {
      const m = DATA_URL.exec(img.dataUrl);
      if (!m) {
        return null;
      }
      const path = `${userId}/cat/${randomUUID()}.${EXT[m[1]]}`;
      const { error } = await admin.storage
        .from(PRIVATE_BUCKET)
        .upload(path, Buffer.from(m[3], 'base64'), { contentType: m[1], upsert: false });
      if (error) {
        logger.warn('Cat chat: could not store a photo', { error: error.message }, 'cat/chat');
        return null;
      }
      return path;
    })
  );
}

/**
 * The owner's stored photos back as data URLs, for a turn that runs after
 * the request that carried the pixels (a group chat answers one member per
 * request). Paths that are not the owner's, or gone, are skipped.
 */
export async function loadChatImages(userId: string, paths: string[]): Promise<ChatImage[]> {
  const admin = getAdminClient();
  const loaded = await Promise.all(
    paths
      .filter(p => isOwnChatImagePath(p, userId))
      .map(async path => {
        const { data: blob, error } = await admin.storage.from(PRIVATE_BUCKET).download(path);
        if (error || !blob) {
          return null;
        }
        const type = blob.type || 'image/jpeg';
        const base64 = Buffer.from(await blob.arrayBuffer()).toString('base64');
        return { name: path.split('/').pop() ?? path, dataUrl: `data:${type};base64,${base64}` };
      })
  );
  return loaded.filter((img): img is ChatImage => img !== null);
}

/** A short-lived URL for the owner to view a stored photo. */
export async function signedChatImageUrl(path: string): Promise<string | null> {
  const { data, error } = await getAdminClient()
    .storage.from(PRIVATE_BUCKET)
    .createSignedUrl(path, 60 * 10);
  return error ? null : data.signedUrl;
}

/**
 * Copy a private chat photo to the public bucket and return its public URL —
 * for a listing drafted from it. Same owner folder, so existing public-image
 * conventions (and cleanup by owner) hold.
 */
export async function publishChatImage(path: string, userId: string): Promise<string | null> {
  if (!isOwnChatImagePath(path, userId)) {
    return null;
  }
  const admin = getAdminClient();
  const { data: blob, error } = await admin.storage.from(PRIVATE_BUCKET).download(path);
  if (error || !blob) {
    return null;
  }
  const target = `${userId}/listing_${path.split('/').pop()}`;
  const { error: upErr } = await admin.storage
    .from(PUBLIC_BUCKET)
    .upload(target, blob, { contentType: blob.type || undefined, upsert: true });
  if (upErr) {
    logger.warn('Cat chat: could not publish a photo', { error: upErr.message }, 'cat/chat');
    return null;
  }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const direct = await mirrorPublicObject(
    { bucket: PUBLIC_BUCKET, path: target, bytes, contentType: blob.type || undefined },
    { storage: admin.storage }
  );
  return direct ?? storagePublicUrl(admin, PUBLIC_BUCKET, target);
}

/**
 * The newest photo this person sent the Cat, if it is recent — "use the photo
 * I just sent" for an action that runs without the chat's attachment list.
 * Only their own folder is listed, so it can only ever be their photo.
 */
export async function latestChatImagePath(
  userId: string,
  maxAgeMinutes = 60
): Promise<string | null> {
  const { data, error } = await getAdminClient()
    .storage.from(PRIVATE_BUCKET)
    .list(`${userId}/cat`, { limit: 1, sortBy: { column: 'created_at', order: 'desc' } });
  const newest = error ? null : data?.[0];
  if (!newest?.name || !newest.created_at) {
    return null;
  }
  if (Date.now() - new Date(newest.created_at).getTime() > maxAgeMinutes * 60_000) {
    return null;
  }
  const path = `${userId}/cat/${newest.name}`;
  return isOwnChatImagePath(path, userId) ? path : null;
}
