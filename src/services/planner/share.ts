/**
 * A person's own OrangeCat calendar as an address their phone's calendar can
 * subscribe to: https://orangecat.ch/api/calendar/feed/<secret>.ics
 *
 * The secret is the only key, so it is long (32 random bytes) and the person
 * can turn the link off (the row goes) or make a new one (the old stops).
 * The feed holds their own entries, and the bookings and events they are
 * committed to in OrangeCat, so the phone shows someone is coming. To-dos
 * with a day only when the person switched them on, and never what was read
 * from Google or a linked calendar, which already live where they came from.
 */

import { randomBytes } from 'crypto';
import { API_ROUTES } from '@/config/api-routes';
import { APP_NAME, SITE_URL } from '@/config/brand';
import { DATABASE_TABLES } from '@/config/database-tables';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { readCommitments } from './commitments';
import { writeCalendarFile } from './ics-write';
import { commitmentEvent, entryEvents, todoEvents } from './share-feed';
import { handZone } from './zone';

const TOKEN = /^[A-Za-z0-9_-]{40,64}$/;
/** What a subscriber is given: the last month and the coming year. */
const PAST_DAYS = 31;
const AHEAD_DAYS = 366;

export interface ShareLinks {
  /** https:// — to copy, or for Outlook's "subscribe from web". */
  https: string;
  /** webcal:// — opens Apple Calendar (and most desktop calendars) at once. */
  webcal: string;
  /** Google Calendar's own "add by URL" page with the address filled in. */
  google: string;
}

/** The three ways to hand the same feed to a calendar app. Pure. */
export function shareLinks(token: string, site: string = SITE_URL): ShareLinks {
  const https = new URL(API_ROUTES.CALENDAR.FEED(token), site).toString();
  const webcal = https.replace(/^https?:\/\//, 'webcal://');
  return {
    https,
    webcal,
    google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`,
  };
}

export function isShareToken(value: unknown): value is string {
  return typeof value === 'string' && TOKEN.test(value);
}

export interface CalendarShare {
  /** Null when it is off. */
  links: ShareLinks | null;
  /** Whether to-dos with a day are in it; off until the person says so. */
  todos: boolean;
}

export async function readShare(
  supabase: AnySupabaseClient,
  userId: string
): Promise<CalendarShare> {
  const { data } = await fromTable(supabase, DATABASE_TABLES.CALENDAR_SHARE_TOKENS)
    .select('token, include_todos')
    .eq('user_id', userId)
    .maybeSingle();
  const row = data as { token?: string; include_todos?: boolean } | null;
  return row?.token
    ? { links: shareLinks(row.token), todos: row.include_todos === true }
    : { links: null, todos: false };
}

/** Put the to-dos in, or leave them out. False when there is no link to change. */
export async function shareTodos(
  supabase: AnySupabaseClient,
  userId: string,
  todos: boolean
): Promise<boolean> {
  const { data, error } = await fromTable(supabase, DATABASE_TABLES.CALENDAR_SHARE_TOKENS)
    .update({ include_todos: todos })
    .eq('user_id', userId)
    .select('user_id');
  if (error) {
    throw new Error(error.message);
  }
  return Array.isArray(data) && data.length > 0;
}

/** Make the link, or a new one in place of the old (which then stops working). */
export async function makeShare(
  supabase: AnySupabaseClient,
  userId: string
): Promise<ShareLinks | null> {
  const token = randomBytes(32).toString('base64url');
  const { error } = await fromTable(supabase, DATABASE_TABLES.CALENDAR_SHARE_TOKENS).upsert(
    { user_id: userId, token, created_at: new Date().toISOString() },
    { onConflict: 'user_id' }
  );
  return error ? null : shareLinks(token);
}

export async function stopShare(supabase: AnySupabaseClient, userId: string): Promise<void> {
  await fromTable(supabase, DATABASE_TABLES.CALENDAR_SHARE_TOKENS).delete().eq('user_id', userId);
}

/**
 * The feed behind a secret, or null when no such link exists. `admin` must
 * be the service-role client: the person asking is a calendar app, not
 * signed in, and the secret is what proves the calendar is theirs to read.
 */
export async function feedForToken(
  admin: AnySupabaseClient,
  token: string,
  now: Date = new Date(),
  commitments: typeof readCommitments = readCommitments
): Promise<string | null> {
  if (!isShareToken(token)) {
    return null;
  }
  const { data } = await fromTable(admin, DATABASE_TABLES.CALENDAR_SHARE_TOKENS)
    .select('user_id, include_todos')
    .eq('token', token)
    .maybeSingle();
  const owner = data as { user_id?: string; include_todos?: boolean } | null;
  const userId = owner?.user_id;
  if (!userId) {
    return null;
  }
  // The zone the entries were written in, fallback included: read in UTC, a
  // whole day that began at midnight in Zurich was the day before.
  const zone = await handZone(admin, userId);
  const from = new Date(now.getTime() - PAST_DAYS * 86_400_000);
  const until = new Date(now.getTime() + AHEAD_DAYS * 86_400_000);
  const entries = await entryEvents(admin, userId, from, until, zone);
  const todos =
    entries && owner.include_todos === true
      ? await todoEvents(admin, userId, from, until, { zone, now, entries })
      : [];
  if (!entries || !todos) {
    // The route answers "not just now" and the phone keeps what it has.
    throw new Error('The calendar behind this link could not be read');
  }
  const committed = await commitments(userId, from, until).catch(() => []);
  return writeCalendarFile(
    APP_NAME,
    [...entries, ...committed.map(commitmentEvent), ...todos],
    now
  );
}
