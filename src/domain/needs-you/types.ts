/**
 * One thing that waits for a person: what it is, since when, and the one
 * action that settles it. Every screen and every message that says "this
 * needs you" shows these, read by ./read.ts.
 */

import type { NeedsYouGroup, NeedsYouKind } from '@/config/needs-you';
import type { AnySupabaseClient } from '@/lib/supabase/types';

/** What can be done to an item without leaving the list. */
export type NeedsYouAct =
  /** "It arrived" (and "Not yet", for a payment made in another app). */
  | { type: 'claim'; id: string; canDeny: boolean }
  /** "Mark as sent". */
  | { type: 'order'; id: string }
  /** Opening it is all there is: the bell's row is read. */
  | { type: 'seen'; id: string };

export interface NeedsYouItem {
  /** The same for as long as this waits, and never used for another thing. */
  key: string;
  kind: NeedsYouKind;
  group: NeedsYouGroup;
  /** What it is, in one line that stands by itself. */
  text: string;
  /** A second, quieter line. */
  detail?: string;
  /** Since when it waits. */
  since: string;
  /** When it happens, for something with a time. */
  at?: string;
  /** The one action: its words, and the page it is done on. */
  action: { label: string; href: string };
  act?: NeedsYouAct;
  /** Bell rows that already stand for this item, by what they point at (see countForBell). */
  countedBy?: string[];
}

/** What every source is handed. The client is the server's own: each query names the person. */
export interface FeedContext {
  db: AnySupabaseClient;
  userId: string;
  /** The person's actors (their own and their identities'), for rows owned by an actor. */
  actorIds: string[];
  now: Date;
  /** The clock times are worded in. */
  zone: string;
  /** Since when the list exists (./start.ts); null when that cannot be read. */
  startedAt: Date | null;
}

export type Feeder = (ctx: FeedContext) => Promise<NeedsYouItem[]>;

/** Rows of a query. A failed read throws, so one broken source is skipped and logged, not shown as empty. */
export async function rowsOf<T>(
  query: PromiseLike<{ data: unknown; error: unknown }>
): Promise<T[]> {
  const { data, error } = await query;
  if (error) {
    throw error;
  }
  return (Array.isArray(data) ? data : []) as T[];
}
