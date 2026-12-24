/**
 * The thread a bot and one person talk in: where a routine, a task handed
 * over and a message in Messages all land. Reaches no model, so a job that
 * must not can use it.
 */
import { DATABASE_TABLES } from '@/config/database-tables';
import { STATUS } from '@/config/database-constants';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';

export interface ThreadOf {
  /** The one used before, when there is one. */
  conversation_id: string | null;
  assistant_id: string;
  user_id: string;
}

/**
 * The thread used before while it is still open, else the bot's newest open
 * one, else a new one. A thread the person archived takes no more messages: a
 * routine that kept writing to one failed every morning and nobody was told.
 */
export async function ensureThread(admin: AnySupabaseClient, row: ThreadOf): Promise<string> {
  const open = () =>
    fromTable(admin, DATABASE_TABLES.AI_CONVERSATIONS)
      .select('id')
      .eq('assistant_id', row.assistant_id)
      .eq('user_id', row.user_id)
      .eq('status', STATUS.AI_CONVERSATIONS.ACTIVE);
  if (row.conversation_id) {
    const { data: used } = await open().eq('id', row.conversation_id).maybeSingle();
    if (used) {
      return (used as { id: string }).id;
    }
  }
  const { data: existing } = await open()
    .order('last_message_at', { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  if (existing) {
    return (existing as { id: string }).id;
  }
  const { data, error } = await fromTable(admin, DATABASE_TABLES.AI_CONVERSATIONS)
    .insert({
      assistant_id: row.assistant_id,
      user_id: row.user_id,
      status: STATUS.AI_CONVERSATIONS.ACTIVE,
    })
    .select('id')
    .single();
  if (error) {
    throw error;
  }
  return (data as { id: string }).id;
}

/** One line in the thread that neither the person nor the bot typed: what became of something. */
export async function noteInThread(
  supabase: AnySupabaseClient,
  conversationId: string,
  content: string,
  outcome: { action_id: string; ok: boolean; own?: boolean; status?: string }
): Promise<string | null> {
  const { error } = await fromTable(supabase, DATABASE_TABLES.AI_MESSAGES).insert({
    conversation_id: conversationId,
    role: 'assistant',
    content,
    tokens_used: 0,
    cost_btc: 0,
    api_cost_btc: 0,
    creator_markup_btc: 0,
    metadata: { outcome },
  });
  return error ? String(error.message ?? 'not stored') : null;
}
