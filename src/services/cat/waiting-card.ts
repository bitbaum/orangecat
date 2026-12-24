/**
 * The question a bot asked in one thread that nobody answered yet, as the chat
 * draws it. The card used to live only in the open page, so a reload lost it
 * while the bot went on waiting.
 */
import { DATABASE_TABLES } from '@/config/database-tables';
import { STATUS } from '@/config/database-constants';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import type { PendingAction } from './action-types';

export async function waitingCardIn(
  supabase: AnySupabaseClient,
  userId: string,
  conversationId: string
): Promise<PendingAction | null> {
  const { data } = await fromTable(supabase, DATABASE_TABLES.CAT_PENDING_ACTIONS)
    .select(
      'id, action_id, category, parameters, description, conversation_id, expires_at, grant_on_confirm'
    )
    .eq('user_id', userId)
    .eq('conversation_id', conversationId)
    .eq('status', STATUS.CAT_PENDING_ACTIONS.PENDING)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) {
    return null;
  }
  return {
    id: data.id,
    actionId: data.action_id,
    category: data.category,
    parameters: data.parameters ?? {},
    description: data.description,
    conversationId: data.conversation_id,
    expiresAt: data.expires_at,
    grantOnConfirm: data.grant_on_confirm === true,
  };
}
