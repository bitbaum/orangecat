/**
 * People who wait for an answer from this person: a booking request not yet
 * accepted or declined, and a message from a person that was not read.
 */

import { CAT_USERNAME } from '@/config/cat-identity';
import { DATABASE_TABLES } from '@/config/database-tables';
import { STATUS } from '@/config/database-constants';
import { NEEDS_YOU_COPY, NEEDS_YOU_GROUP, NEEDS_YOU_PER_KIND } from '@/config/needs-you';
import { ROUTES } from '@/config/routes';
import { fromTable } from '@/lib/supabase/untyped';
import { rowsOf, type FeedContext, type NeedsYouItem } from '../types';
import { whenWords } from '../when';
import { namesOf } from './money';

interface BookingRow {
  id: string;
  customer_user_id: string | null;
  starts_at: string;
  timezone: string | null;
  created_at: string | null;
}

/** Somebody asked to book this person, and the request is still open. */
export async function bookingRequests(ctx: FeedContext): Promise<NeedsYouItem[]> {
  if (ctx.actorIds.length === 0) {
    return [];
  }
  const rows = await rowsOf<BookingRow>(
    fromTable(ctx.db, DATABASE_TABLES.BOOKINGS)
      .select('id, customer_user_id, starts_at, timezone, created_at')
      .in('provider_actor_id', ctx.actorIds)
      .eq('status', STATUS.BOOKINGS.PENDING)
      .gte('starts_at', ctx.now.toISOString())
      .order('starts_at', { ascending: true })
      .limit(NEEDS_YOU_PER_KIND)
  );
  if (rows.length === 0) {
    return [];
  }
  const names = await namesOf(
    ctx,
    rows.flatMap(r => (r.customer_user_id ? [r.customer_user_id] : []))
  );
  return rows.map(row => ({
    key: `booking_request:${row.id}`,
    kind: 'booking_request' as const,
    group: NEEDS_YOU_GROUP.booking_request,
    text: NEEDS_YOU_COPY.bookingRequest(
      row.customer_user_id ? (names.get(row.customer_user_id) ?? null) : null,
      whenWords(row.starts_at, ctx.zone, ctx.now)
    ),
    since: row.created_at ?? ctx.now.toISOString(),
    at: row.starts_at,
    action: { label: NEEDS_YOU_COPY.act.answer, href: ROUTES.DASHBOARD.BOOKINGS_VIEW(row.id) },
  }));
}

interface SeatRow {
  conversation_id: string;
  last_read_at: string | null;
}

interface ConversationRow {
  id: string;
  last_message_at: string | null;
  last_message_sender_id: string | null;
}

interface SenderRow {
  id: string;
  name: string | null;
  username: string | null;
}

/** Conversations looked at: a person with more open threads than this still gets their newest. */
const SEATS_READ = 300;

/**
 * A message from a person, in a conversation of two, that this person has not
 * read. A bot's and the Cat's messages are not somebody waiting, and a muted
 * conversation was muted on purpose.
 *
 * The key carries the read mark: a new unread stretch in the same
 * conversation is a new item, and one stretch is told about once however
 * many messages it holds.
 */
export async function unreadMessages(ctx: FeedContext): Promise<NeedsYouItem[]> {
  const seats = await rowsOf<SeatRow>(
    fromTable(ctx.db, DATABASE_TABLES.CONVERSATION_PARTICIPANTS)
      .select('conversation_id, last_read_at')
      .eq('user_id', ctx.userId)
      .eq('is_active', true)
      .eq('muted', false)
      .limit(SEATS_READ)
  );
  if (seats.length === 0) {
    return [];
  }
  const readAt = new Map(seats.map(s => [s.conversation_id, s.last_read_at]));
  const conversations = await rowsOf<ConversationRow>(
    fromTable(ctx.db, DATABASE_TABLES.CONVERSATIONS)
      .select('id, last_message_at, last_message_sender_id')
      .in('id', [...readAt.keys()])
      .eq('is_group', false)
      .neq('last_message_sender_id', ctx.userId)
      .order('last_message_at', { ascending: false })
      .limit(NEEDS_YOU_PER_KIND)
  );
  const unread = conversations.filter(c => {
    if (!c.last_message_at || !c.last_message_sender_id) {
      return false;
    }
    const read = readAt.get(c.id);
    return !read || new Date(c.last_message_at).getTime() > new Date(read).getTime();
  });
  if (unread.length === 0) {
    return [];
  }
  const senderIds = [...new Set(unread.map(c => c.last_message_sender_id as string))];
  const [senders, seatsOfBots] = await Promise.all([
    rowsOf<SenderRow>(
      fromTable(ctx.db, DATABASE_TABLES.PROFILES).select('id, name, username').in('id', senderIds)
    ),
    rowsOf<{ user_id: string }>(
      fromTable(ctx.db, DATABASE_TABLES.COMPANION_SEATS).select('user_id').in('user_id', senderIds)
    ),
  ]);
  const bots = new Set(seatsOfBots.map(s => s.user_id));
  const people = new Map(
    senders.filter(s => s.username !== CAT_USERNAME && !bots.has(s.id)).map(s => [s.id, s])
  );
  const items: NeedsYouItem[] = [];
  for (const c of unread) {
    const sender = people.get(c.last_message_sender_id as string);
    if (!sender) {
      continue;
    }
    const who = sender.name?.trim() || (sender.username ? `@${sender.username}` : null);
    if (!who) {
      continue;
    }
    items.push({
      key: `message:${c.id}:${readAt.get(c.id) ?? 'unread'}`,
      kind: 'message',
      group: NEEDS_YOU_GROUP.message,
      text: NEEDS_YOU_COPY.message(who),
      since: c.last_message_at as string,
      action: {
        label: NEEDS_YOU_COPY.act.reply,
        href: ROUTES.MESSAGES_WITH_CONVERSATION(c.id),
      },
    });
  }
  return items;
}
