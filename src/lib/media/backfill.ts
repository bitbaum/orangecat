/**
 * The background copy: every object of a PUBLIC Supabase bucket that the public
 * media bucket does not hold yet is copied there, slowly, by one process at a
 * time (a lease taken under a Postgres advisory lock, see the migration
 * 20261126120000_public_pictures_are_copied_to_the_media_bucket.sql).
 *
 * Idempotent: what is already there with the same size is skipped, so a run
 * that stops halfway is finished by the next one. A picture deleted from
 * storage is removed from the public bucket by the next complete run
 * (planRemoval), so a public copy never outlives its original by more than a
 * run. Private buckets are never read: the database lists only public ones,
 * and planCopy keeps only the buckets OrangeCat declares public (keys.ts).
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { logger } from '@/utils/logger';
import type { MediaBucket } from './bucket';
import {
  forgetMediaObjects,
  mediaIndexSize,
  noteMediaObject,
  replaceMediaIndex,
} from './direct-index';
import { mediaObjectKey } from './keys';
import { readStorageObject } from './mirror';
import { planCopy, planRemoval, restAfter, type SourceObject } from './plan';

export interface BackfillDeps {
  admin: SupabaseClient;
  bucket: MediaBucket;
  holder: string;
  kbps: number;
  pageSize?: number;
  leaseSeconds?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

export interface BackfillResult {
  ran: boolean;
  scanned: number;
  copied: number;
  failed: number;
  bytes: number;
  removed: number;
}

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

async function claim(admin: SupabaseClient, holder: string, seconds: number): Promise<boolean> {
  const { data, error } = await admin.rpc('media_mirror_claim', {
    p_holder: holder,
    p_ttl_seconds: seconds,
  });
  return !error && data === true;
}

export async function runMediaBackfill(deps: BackfillDeps): Promise<BackfillResult> {
  const { admin, bucket, holder, kbps, sleep = wait, now = Date.now } = deps;
  const pageSize = deps.pageSize ?? 200;
  const leaseSeconds = deps.leaseSeconds ?? 600;
  const result: BackfillResult = {
    ran: false,
    scanned: 0,
    copied: 0,
    failed: 0,
    bytes: 0,
    removed: 0,
  };

  if (!(await claim(admin, holder, leaseSeconds))) {
    return result;
  }
  result.ran = true;
  let claimedAt = now();
  try {
    const startedAt = now();
    const heldAtStart = await bucket.list();
    replaceMediaIndex(heldAtStart, startedAt);
    const seen = new Set<string>();
    let after: [string, string] = ['', ''];
    for (;;) {
      const { data, error } = await admin.rpc('media_mirror_public_objects', {
        p_after_bucket: after[0],
        p_after_name: after[1],
        p_limit: pageSize,
      });
      if (error) {
        throw new Error(error.message);
      }
      const rows = (data ?? []) as SourceObject[];
      if (rows.length === 0) {
        break;
      }
      result.scanned += rows.length;
      after = [rows[rows.length - 1].bucket_id, rows[rows.length - 1].name];
      for (const row of rows) {
        seen.add(mediaObjectKey({ bucket: row.bucket_id, path: row.name }));
      }
      for (const object of planCopy(rows, mediaIndexSize)) {
        if (now() - claimedAt > (leaseSeconds * 1000) / 2) {
          if (!(await claim(admin, holder, leaseSeconds))) {
            return result;
          }
          claimedAt = now();
        }
        const read = await readStorageObject(admin.storage, object).catch(() => null);
        if (!read) {
          result.failed += 1;
          continue;
        }
        const key = mediaObjectKey(object);
        try {
          await bucket.put(key, read.bytes, object.contentType || read.contentType);
          noteMediaObject(key, read.bytes.byteLength);
          result.copied += 1;
          result.bytes += read.bytes.byteLength;
        } catch {
          result.failed += 1;
        }
        await sleep(restAfter(read.bytes.byteLength, kbps));
      }
      if (rows.length < pageSize) {
        break;
      }
    }
    // Reached only when every page was read: a partial scan removes nothing.
    const removal = planRemoval(heldAtStart, seen);
    if (removal.length > 0) {
      await bucket.remove(removal);
      forgetMediaObjects(removal);
      result.removed = removal.length;
    }
  } catch (error) {
    logger.warn(
      'Public media copy stopped',
      { error: error instanceof Error ? error.message : String(error) },
      'Media'
    );
  } finally {
    await admin.rpc('media_mirror_release', { p_holder: holder }).then(
      () => undefined,
      () => undefined
    );
  }
  return result;
}
