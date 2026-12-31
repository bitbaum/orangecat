/**
 * Since when the needs-you list speaks outside Home.
 *
 * One row, written by the migration that brought the list
 * (needs_you_start). Everything that tells a person something (the emails,
 * the bell rows, the morning message) only speaks of what began to wait after
 * this moment, so the day the list arrived nobody got a message about last
 * month. It is also the moment "Mark as sent" began to exist: an order paid
 * before it could never be marked, and is not held against its seller.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';

/** It never changes once written, so one read serves the process. A miss is not kept. */
let known: Date | null = null;

/** The moment, or null when the row cannot be read: then nothing is told. */
export async function tellingStartedAt(admin: AnySupabaseClient): Promise<Date | null> {
  if (known) {
    return known;
  }
  const { data, error } = (await fromTable(admin, DATABASE_TABLES.NEEDS_YOU_START)
    .select('started_at')
    .limit(1)
    .maybeSingle()) as { data: { started_at: string } | null; error: unknown };
  if (error || !data?.started_at) {
    return null;
  }
  const at = new Date(data.started_at);
  if (Number.isNaN(at.getTime())) {
    return null;
  }
  known = at;
  return at;
}

/** For tests: forget what was read. */
export function forgetTellingStart(): void {
  known = null;
}
