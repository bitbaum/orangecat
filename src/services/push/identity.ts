/**
 * The key pair this site signs its pushes with (VAPID, RFC 8292).
 *
 * It lives in the database (push_identity, one row, service role only) and is
 * made the first time it is needed, so turning notifications on never waits
 * for somebody to put a key into an environment file. Every subscription is
 * bound to the public half: the pair is made once and never replaced.
 */

import webpush from 'web-push';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DATABASE_TABLES } from '@/config/database-tables';
import { fromTable } from '@/lib/supabase/untyped';

export interface PushIdentity {
  publicKey: string;
  privateKey: string;
}

let known: PushIdentity | null = null;

async function read(admin: SupabaseClient): Promise<PushIdentity | null> {
  const { data } = await fromTable(admin, DATABASE_TABLES.PUSH_IDENTITY)
    .select('public_key, private_key')
    .maybeSingle();
  const row = data as { public_key?: string; private_key?: string } | null;
  return row?.public_key && row.private_key
    ? { publicKey: row.public_key, privateKey: row.private_key }
    : null;
}

export async function pushIdentity(admin: SupabaseClient): Promise<PushIdentity> {
  if (known) {
    return known;
  }
  let identity = await read(admin);
  if (!identity) {
    const made = webpush.generateVAPIDKeys();
    // Two servers may get here together: the primary key lets one row in, and
    // both then read the row that won.
    await fromTable(admin, DATABASE_TABLES.PUSH_IDENTITY).upsert(
      { only_one: true, public_key: made.publicKey, private_key: made.privateKey },
      { onConflict: 'only_one', ignoreDuplicates: true }
    );
    identity = await read(admin);
  }
  if (!identity) {
    throw new Error('The push key pair could not be read or made');
  }
  known = identity;
  return identity;
}

/** For tests: forget the pair this process read. */
export function forgetPushIdentity(): void {
  known = null;
}
