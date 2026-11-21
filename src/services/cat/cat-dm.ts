/**
 * The Cat writing first, in Messages: one direct conversation between a
 * person and the Cat, found or opened, and the Cat's message in it.
 *
 * The owner, 2026-11-15, on "Your day": "Would I be receiving that in my
 * OrangeCat as well, in messages? I would like that." A notification is read
 * and gone; a message in the Cat's conversation can be answered right there
 * ("move the dentist to 10"), and the Cat answers a direct conversation
 * (services/mentions). So the morning digest is a message from the Cat.
 *
 * Server only, with the admin client: the sender is the Cat's account, which
 * nobody signs in to (features/messaging/server/write-message.ts).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { DATABASE_TABLES } from '@/config/database-tables';
import { createConvRecord } from '@/features/messaging/server/shared';
import { writeMessage } from '@/features/messaging/server/write-message';
import { fromTable } from '@/lib/supabase/untyped';
import { ensureCatAccount } from '@/services/mentions/cat-account';

/** The one conversation of exactly this person and the Cat, or a new one. */
export async function catConversationWith(
  admin: SupabaseClient,
  catId: string,
  userId: string
): Promise<string> {
  const { data: mine } = await fromTable(admin, DATABASE_TABLES.CONVERSATION_PARTICIPANTS)
    .select('conversation_id')
    .eq('user_id', userId)
    .eq('is_active', true);
  const ids = ((mine ?? []) as Array<{ conversation_id: string }>).map(r => r.conversation_id);
  if (ids.length > 0) {
    const { data: withCat } = await fromTable(admin, DATABASE_TABLES.CONVERSATION_PARTICIPANTS)
      .select('conversation_id')
      .eq('user_id', catId)
      .eq('is_active', true)
      .in('conversation_id', ids);
    for (const row of (withCat ?? []) as Array<{ conversation_id: string }>) {
      const { data: members } = await fromTable(admin, DATABASE_TABLES.CONVERSATION_PARTICIPANTS)
        .select('user_id')
        .eq('conversation_id', row.conversation_id)
        .eq('is_active', true);
      if ((members ?? []).length === 2) {
        return row.conversation_id;
      }
    }
  }
  const id = await createConvRecord(admin, { created_by: userId, is_group: false });
  const { error } = await fromTable(admin, DATABASE_TABLES.CONVERSATION_PARTICIPANTS).insert([
    { conversation_id: id, user_id: userId, role: 'member', is_active: true },
    { conversation_id: id, user_id: catId, role: 'member', is_active: true },
  ]);
  if (error) {
    await fromTable(admin, DATABASE_TABLES.CONVERSATIONS).delete().eq('id', id);
    throw new Error('The conversation with the Cat could not be opened.');
  }
  return id;
}

export type CatDmOutcome = 'sent' | 'already' | 'failed';

/**
 * Write `content` as the Cat into its conversation with the person, once per
 * `key` (e.g. "cat-brief:day:2026-11-16"). Never throws.
 */
export async function catWritesTo(
  admin: SupabaseClient,
  userId: string,
  content: string,
  key: string,
  /** What the message is, kept on it: the morning digest, or a routine's answer. */
  kind: 'cat_brief' | 'cat_routine' = 'cat_brief'
): Promise<CatDmOutcome> {
  try {
    const cat = await ensureCatAccount(admin);
    if (!cat || cat.id === userId) {
      return 'failed';
    }
    const conversationId = await catConversationWith(admin, cat.id, userId);
    const { data: earlier } = await fromTable(admin, DATABASE_TABLES.MESSAGES)
      .select('id')
      .eq('conversation_id', conversationId)
      .eq('sender_id', cat.id)
      .eq('metadata->>key', key)
      .limit(1);
    if ((earlier ?? []).length > 0) {
      return 'already';
    }
    await writeMessage(admin, {
      conversationId,
      senderId: cat.id,
      content,
      metadata: { is_cat_reply: true, kind, key },
    });
    return 'sent';
  } catch {
    return 'failed';
  }
}
