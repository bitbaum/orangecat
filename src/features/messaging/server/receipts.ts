/**
 * Delivered, read and when; delete for me; what an edited message said.
 *
 * Read with the service role and decided by PARTICIPATION, like the files
 * (./attachments.ts): the tables have no policy for a browser role.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { DATABASE_TABLES } from '@/config/database-tables';
import { fromTable } from '@/lib/supabase/untyped';
import { logger } from '@/utils/logger';
import { isActiveParticipant } from './attachments';

export type MarkKind = 'delivered' | 'read';

const COLUMN: Record<MarkKind, 'last_delivered_at' | 'last_read_at'> = {
  delivered: 'last_delivered_at',
  read: 'last_read_at',
};

/**
 * This person's device received (or they read) the conversation now.
 *
 * Moves their mark to now, and logs the moment only when there was something
 * new since the last one: opening a conversation ten times with nothing new
 * writes one row, not ten. Reading counts as receiving.
 *
 * @returns false when the caller is not in the conversation.
 */
export async function recordMark(
  admin: SupabaseClient,
  conversationId: string,
  userId: string,
  kind: MarkKind
): Promise<boolean> {
  const { data } = await fromTable(admin, DATABASE_TABLES.CONVERSATION_PARTICIPANTS)
    .select('last_read_at, last_delivered_at')
    .eq('conversation_id', conversationId)
    .eq('user_id', userId)
    .eq('is_active', true)
    .maybeSingle();
  const row = data as { last_read_at: string | null; last_delivered_at: string | null } | null;
  if (!row) {
    return false;
  }
  const { data: conversation } = await fromTable(admin, DATABASE_TABLES.CONVERSATIONS)
    .select('last_message_at')
    .eq('id', conversationId)
    .maybeSingle();
  const lastMessageAt = (conversation as { last_message_at: string | null } | null)
    ?.last_message_at;
  const now = new Date().toISOString();
  const kinds: MarkKind[] = kind === 'read' ? ['read', 'delivered'] : ['delivered'];

  const update: Record<string, string> = {};
  const marks: Array<{ conversation_id: string; user_id: string; kind: MarkKind; at: string }> = [];
  for (const k of kinds) {
    const before = row[COLUMN[k]];
    const somethingNew =
      !before || (lastMessageAt !== null && lastMessageAt !== undefined && before < lastMessageAt);
    if (k === 'delivered' && kind === 'read' && !somethingNew) {
      continue;
    }
    update[COLUMN[k]] = now;
    if (somethingNew) {
      marks.push({ conversation_id: conversationId, user_id: userId, kind: k, at: now });
    }
  }
  if (Object.keys(update).length > 0) {
    const { error } = await fromTable(admin, DATABASE_TABLES.CONVERSATION_PARTICIPANTS)
      .update(update)
      .eq('conversation_id', conversationId)
      .eq('user_id', userId)
      .eq('is_active', true);
    if (error) {
      throw new Error(error.message);
    }
  }
  if (marks.length > 0) {
    const { error } = await fromTable(admin, DATABASE_TABLES.MESSAGE_RECEIPT_MARKS).insert(marks);
    if (error) {
      // The tick still moved; only the exact time in Info is lost.
      logger.warn('Could not log a receipt', { error: error.message }, 'Messages');
    }
  }
  return true;
}

export interface ReceiptDto {
  actorId: string;
  deliveredAt: string | null;
  readAt: string | null;
}

interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  created_at: string;
  is_deleted: boolean;
}

async function messageOf(admin: SupabaseClient, messageId: string): Promise<MessageRow | null> {
  const { data } = await fromTable(admin, DATABASE_TABLES.MESSAGES)
    .select('id, conversation_id, sender_id, created_at, is_deleted')
    .eq('id', messageId)
    .maybeSingle();
  return (data as MessageRow | null) ?? null;
}

/** The first moment at or after `from` among these, or null. Pure. */
export function firstAtOrAfter(times: readonly string[], from: string): string | null {
  let first: string | null = null;
  for (const t of times) {
    if (t >= from && (first === null || t < first)) {
      first = t;
    }
  }
  return first;
}

/**
 * Who has the viewer's own message and who has read it, and when. Only the
 * sender may ask. A person whose mark passed the message before marks were
 * logged gets their mark's time: the moment is not older than that.
 */
export async function receiptsFor(
  admin: SupabaseClient,
  viewerId: string,
  messageId: string
): Promise<ReceiptDto[] | null> {
  const message = await messageOf(admin, messageId);
  if (!message || message.is_deleted || message.sender_id !== viewerId) {
    return null;
  }
  const { data: people } = await fromTable(admin, DATABASE_TABLES.CONVERSATION_PARTICIPANTS)
    .select('user_id, last_read_at, last_delivered_at')
    .eq('conversation_id', message.conversation_id)
    .eq('is_active', true)
    .neq('user_id', viewerId);
  const others = (people ?? []) as Array<{
    user_id: string;
    last_read_at: string | null;
    last_delivered_at: string | null;
  }>;
  if (others.length === 0) {
    return [];
  }
  const { data: rows } = await fromTable(admin, DATABASE_TABLES.MESSAGE_RECEIPT_MARKS)
    .select('user_id, kind, at')
    .eq('conversation_id', message.conversation_id)
    .gte('at', message.created_at)
    .in(
      'user_id',
      others.map(o => o.user_id)
    )
    .order('at', { ascending: true })
    .limit(500);
  const marks = (rows ?? []) as Array<{ user_id: string; kind: MarkKind; at: string }>;
  const sent = message.created_at;
  const later = (t: string | null) => (t && new Date(t) >= new Date(sent) ? t : null);
  return others.map(o => {
    const mine = marks.filter(m => m.user_id === o.user_id);
    const readAt =
      firstAtOrAfter(
        mine.filter(m => m.kind === 'read').map(m => m.at),
        sent
      ) ?? later(o.last_read_at);
    const deliveredAt =
      firstAtOrAfter(
        mine.filter(m => m.kind === 'delivered').map(m => m.at),
        sent
      ) ??
      later(o.last_delivered_at) ??
      readAt;
    return { actorId: o.user_id, deliveredAt, readAt };
  });
}

/** What a message said before each edit, oldest first, for its conversation. */
export async function editsOf(
  admin: SupabaseClient,
  viewerId: string,
  messageId: string
): Promise<Array<{ body: string; replacedAt: string }> | null> {
  const message = await messageOf(admin, messageId);
  if (
    !message ||
    message.is_deleted ||
    !(await isActiveParticipant(admin, message.conversation_id, viewerId))
  ) {
    return null;
  }
  const { data } = await fromTable(admin, DATABASE_TABLES.MESSAGE_EDITS)
    .select('body, replaced_at')
    .eq('message_id', messageId)
    .order('replaced_at', { ascending: true })
    .limit(50);
  return ((data ?? []) as Array<{ body: string; replaced_at: string }>).map(e => ({
    body: e.body,
    replacedAt: e.replaced_at,
  }));
}

/** Keep the words a message had before an edit. */
export async function keepEdit(
  admin: SupabaseClient,
  messageId: string,
  previous: string
): Promise<void> {
  if (!previous.trim()) {
    return;
  }
  const { error } = await fromTable(admin, DATABASE_TABLES.MESSAGE_EDITS).insert({
    message_id: messageId,
    body: previous,
  });
  if (error) {
    logger.warn('Could not keep an edit', { error: error.message }, 'Messages');
  }
}

/** "Delete for me": gone from this person's view only. */
export async function hideMessage(
  admin: SupabaseClient,
  viewerId: string,
  messageId: string
): Promise<boolean> {
  const message = await messageOf(admin, messageId);
  if (!message || !(await isActiveParticipant(admin, message.conversation_id, viewerId))) {
    return false;
  }
  const { error } = await fromTable(admin, DATABASE_TABLES.MESSAGE_HIDDEN).upsert(
    { message_id: messageId, user_id: viewerId },
    { onConflict: 'message_id,user_id' }
  );
  return !error;
}

/** Which of these messages this person deleted for themselves. */
export async function hiddenAmong(
  admin: SupabaseClient,
  viewerId: string,
  messageIds: readonly string[]
): Promise<Set<string>> {
  if (messageIds.length === 0) {
    return new Set();
  }
  const { data } = await fromTable(admin, DATABASE_TABLES.MESSAGE_HIDDEN)
    .select('message_id')
    .eq('user_id', viewerId)
    .in('message_id', [...messageIds]);
  return new Set(((data ?? []) as Array<{ message_id: string }>).map(r => r.message_id));
}
