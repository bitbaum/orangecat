/**
 * What is worth a push, and what it says.
 *
 * A message: everyone else in the conversation who has not muted it, under
 * the sender's name, leading to the conversation in Catbot. A notification
 * row: its own title and words, leading where the row leads. Likes, follows
 * and matches stay in the bell: nobody's pocket buzzes for a like.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { DATABASE_TABLES } from '@/config/database-tables';
import type { InAppNotificationType } from '@/config/notification-types';
import { ROUTES } from '@/config/routes';
import { fromTable } from '@/lib/supabase/untyped';
import { logger } from '@/utils/logger';
import { pushToUsers } from './send';

/** Kept in the bell only. */
export const QUIET_PUSH_TYPES: ReadonlySet<InAppNotificationType> = new Set([
  'like',
  'follow',
  'match',
]);

const NO_WORDS = 'Sent you something';

/** A message was written: tell the others in the conversation. Never throws. */
export async function tellConversation(
  admin: SupabaseClient,
  message: { conversationId: string; senderId: string; words: string }
): Promise<void> {
  try {
    const { data: seats } = await fromTable(admin, DATABASE_TABLES.CONVERSATION_PARTICIPANTS)
      .select('user_id')
      .eq('conversation_id', message.conversationId)
      .eq('is_active', true)
      .eq('muted', false)
      .neq('user_id', message.senderId);
    const others = ((seats ?? []) as unknown as Array<{ user_id: string }>).map(s => s.user_id);
    if (others.length === 0) {
      return;
    }
    // Asked only once somebody could be told: most messages end above.
    const { count } = await fromTable(admin, DATABASE_TABLES.PUSH_SUBSCRIPTIONS)
      .select('id', { count: 'exact', head: true })
      .in('user_id', others);
    if (!count) {
      return;
    }
    const { data: sender } = await fromTable(admin, DATABASE_TABLES.PROFILES)
      .select('name, username')
      .eq('id', message.senderId)
      .maybeSingle();
    const who = sender as { name?: string | null; username?: string | null } | null;
    await pushToUsers(
      others,
      {
        title: who?.name?.trim() || who?.username || 'New message',
        body: message.words.trim() || NO_WORDS,
        url: ROUTES.AI_ASSISTANTS.TALK_PEOPLE(message.conversationId),
        tag: `c:${message.conversationId}`,
      },
      admin
    );
  } catch (error) {
    logger.warn(
      'A message was not pushed',
      { error: error instanceof Error ? error.message : String(error) },
      'Push'
    );
  }
}

/** A notification row was made: the same words, on the person's devices. */
export function tellNotification(note: {
  userId: string;
  type: InAppNotificationType;
  title: string;
  message?: string | null;
  actionUrl?: string | null;
}): Promise<number> {
  if (QUIET_PUSH_TYPES.has(note.type)) {
    return Promise.resolve(0);
  }
  const words = note.message?.trim();
  return pushToUsers([note.userId], {
    title: note.title,
    body: words && words !== note.title ? words : '',
    url: note.actionUrl || ROUTES.AI_ASSISTANTS.TALK,
  });
}
