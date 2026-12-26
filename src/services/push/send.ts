/**
 * Telling a person's devices something: web push.
 *
 * One function sends (`pushToUsers`), and three places call it: a message
 * written into a conversation (features/messaging/server/write-message.ts),
 * and the two ways a notification row is made (lib/services/notifications.ts,
 * services/notifications/dispatcher.ts). That covers a person writing, a bot
 * answering, a routine reporting, a to-do done and something waiting for a
 * yes.
 *
 * Never throws and is never awaited by what it reports on: a device that
 * cannot be reached must not lose a message or a payment. A device the push
 * service says is gone (404, 410) is forgotten.
 */

import webpush, { WebPushError } from 'web-push';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SITE_URL } from '@/config/brand';
import { DATABASE_TABLES } from '@/config/database-tables';
import { createAdminClient } from '@/lib/supabase/admin';
import { fromTable } from '@/lib/supabase/untyped';
import { logger } from '@/utils/logger';
import { pushIdentity } from './identity';

export interface PushNote {
  title: string;
  body: string;
  /** Where a tap leads: a path on this site. */
  url: string;
  /** Notes with one tag replace each other on the device (one per conversation). */
  tag?: string;
}

interface SubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

const LOG_SOURCE = 'Push';
/** How long the push service keeps a note for a device that is off: a day. */
const KEEP_SECONDS = 86_400;
const TITLE_CHARS = 80;
const BODY_CHARS = 180;

const cut = (text: string, max: number) => {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
};

/** A path on this site, whatever was handed in (an absolute link to it, a path). */
export function pushPath(url: string | null | undefined): string {
  if (!url) {
    return '/';
  }
  if (url.startsWith('/') && !url.startsWith('//')) {
    return url;
  }
  try {
    const parsed = new URL(url);
    return parsed.origin === new URL(SITE_URL).origin
      ? `${parsed.pathname}${parsed.search}${parsed.hash}`
      : '/';
  } catch {
    return '/';
  }
}

/** What the device is sent: small, and nothing but what the notification shows. */
export function pushPayload(note: PushNote): string {
  return JSON.stringify({
    title: cut(note.title, TITLE_CHARS),
    body: cut(note.body, BODY_CHARS),
    url: pushPath(note.url),
    ...(note.tag ? { tag: note.tag } : {}),
  });
}

export async function pushToUsers(
  userIds: readonly string[],
  note: PushNote,
  given?: SupabaseClient
): Promise<number> {
  try {
    const admin = given ?? createAdminClient();
    const ids = [...new Set(userIds)].filter(Boolean);
    if (ids.length === 0) {
      return 0;
    }
    const { data } = await fromTable(admin, DATABASE_TABLES.PUSH_SUBSCRIPTIONS)
      .select('id, user_id, endpoint, p256dh, auth')
      .in('user_id', ids);
    const rows = (data ?? []) as unknown as SubscriptionRow[];
    if (rows.length === 0) {
      return 0;
    }
    const identity = await pushIdentity(admin);
    const payload = pushPayload(note);
    const gone: string[] = [];
    const reached: string[] = [];
    await Promise.all(
      rows.map(async row => {
        try {
          await webpush.sendNotification(
            { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
            payload,
            {
              TTL: KEEP_SECONDS,
              vapidDetails: {
                subject: SITE_URL,
                publicKey: identity.publicKey,
                privateKey: identity.privateKey,
              },
            }
          );
          reached.push(row.id);
        } catch (error) {
          const status = error instanceof WebPushError ? error.statusCode : 0;
          if (status === 404 || status === 410) {
            gone.push(row.id);
          } else {
            logger.warn('A push was not taken', { status, user: row.user_id }, LOG_SOURCE);
          }
        }
      })
    );
    if (gone.length > 0) {
      await fromTable(admin, DATABASE_TABLES.PUSH_SUBSCRIPTIONS).delete().in('id', gone);
    }
    if (reached.length > 0) {
      await fromTable(admin, DATABASE_TABLES.PUSH_SUBSCRIPTIONS)
        .update({ last_ok_at: new Date().toISOString() })
        .in('id', reached);
    }
    return reached.length;
  } catch (error) {
    logger.warn(
      'Push failed',
      { error: error instanceof Error ? error.message : String(error) },
      LOG_SOURCE
    );
    return 0;
  }
}

export const pushToUser = (userId: string, note: PushNote, admin?: SupabaseClient) =>
  pushToUsers([userId], note, admin);
