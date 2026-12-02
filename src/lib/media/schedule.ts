/**
 * Started once per server process from src/instrumentation.ts.
 *
 * - Every process lists the public media bucket at start and every
 *   LIST_EVERY_MS, so it knows which pictures may be given their direct
 *   address (direct-index.ts).
 * - The background copy runs a minute after start and every COPY_EVERY_MS;
 *   the lease lets only one process copy at a time.
 *
 * Nothing starts without the bucket (bucket.ts). Read at run time:
 * MEDIA_BACKFILL=0 stops the copy (the listing still runs);
 * MEDIA_BACKFILL_KBPS is its pace (512).
 */

import { randomUUID } from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/utils/logger';
import { mediaBucket } from './bucket';
import { mediaIndexStats, replaceMediaIndex } from './direct-index';
import { runMediaBackfill } from './backfill';

const LIST_EVERY_MS = 10 * 60_000;
const COPY_EVERY_MS = 6 * 60 * 60_000;
const FIRST_COPY_AFTER_MS = 60_000;
const DEFAULT_KBPS = 512;

const store = globalThis as unknown as { orangecatMediaMirrorStarted?: boolean };

export function startMediaMirror(): void {
  const bucket = mediaBucket();
  if (!bucket || store.orangecatMediaMirrorStarted) {
    return;
  }
  store.orangecatMediaMirrorStarted = true;
  const holder = randomUUID();
  let copying = false;

  const list = () => {
    const startedAt = Date.now();
    return bucket
      .list()
      .then(listed => replaceMediaIndex(listed, startedAt))
      .catch(error =>
        logger.warn('Could not list the public media bucket', { error: String(error) }, 'Media')
      );
  };

  const copy = async () => {
    if (copying || process.env.MEDIA_BACKFILL === '0') {
      return;
    }
    copying = true;
    try {
      const kbps = Number(process.env.MEDIA_BACKFILL_KBPS) || DEFAULT_KBPS;
      const result = await runMediaBackfill({
        admin: getAdminClient() as unknown as SupabaseClient,
        bucket,
        holder,
        kbps,
      });
      if (result.ran) {
        logger.info('Public media copy finished', { ...result, ...mediaIndexStats() }, 'Media');
      }
    } finally {
      copying = false;
    }
  };

  void list();
  setInterval(() => void list(), LIST_EVERY_MS).unref?.();
  setTimeout(() => void copy(), FIRST_COPY_AFTER_MS).unref?.();
  setInterval(() => void copy(), COPY_EVERY_MS).unref?.();
}
