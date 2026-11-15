/**
 * What goes with a message deleted for everyone, besides its words and files:
 * what it said before each edit, and the conversation list's preview when it
 * was the newest message (the list would otherwise keep showing its words).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { DATABASE_TABLES } from '@/config/database-tables';
import { fromTable } from '@/lib/supabase/untyped';
import { logger } from '@/utils/logger';

/** What the list says where a deleted message was the newest. */
export const DELETED_PREVIEW = 'Message deleted';

export async function forgetDeletedMessages(
  admin: SupabaseClient,
  conversationId: string,
  deleted: ReadonlyArray<{ id: string; created_at: string }>
): Promise<void> {
  if (deleted.length === 0) {
    return;
  }
  const { error } = await fromTable(admin, DATABASE_TABLES.MESSAGE_EDITS)
    .delete()
    .in(
      'message_id',
      deleted.map(d => d.id)
    );
  if (error) {
    logger.warn(
      'Could not remove the edits of deleted messages',
      { error: error.message },
      'Messages'
    );
  }
  const { data } = await fromTable(admin, DATABASE_TABLES.CONVERSATIONS)
    .select('last_message_at')
    .eq('id', conversationId)
    .maybeSingle();
  const last = (data as { last_message_at: string | null } | null)?.last_message_at;
  const newest = last ? new Date(last).getTime() : null;
  if (newest !== null && deleted.some(d => new Date(d.created_at).getTime() === newest)) {
    await fromTable(admin, DATABASE_TABLES.CONVERSATIONS)
      .update({ last_message_preview: DELETED_PREVIEW })
      .eq('id', conversationId);
  }
}
