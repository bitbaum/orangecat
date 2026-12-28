/**
 * What was said in a live call, kept in the bot's conversation.
 *
 * A typed turn is stored by the turn itself (services/ai/sendMessage.ts). In
 * a live call the provider hears and answers, and this server sees nothing
 * of it: the browser hands each finished line over, and it is stored here as
 * a line of the same conversation, so the chat reads the same after a reload
 * and the next typed turn has it as history.
 *
 * Nothing is charged: the provider billed the person's own key for the call.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { DATABASE_TABLES } from '@/config/database-tables';
import { fromTable } from '@/lib/supabase/untyped';
import { logger } from '@/utils/logger';

/** `model_used` of a line the voice said: a call, not a chat model. */
export const LIVE_CALL_MODEL = 'live-call';

export async function storeSpokenLine(
  supabase: SupabaseClient,
  convId: string,
  role: 'user' | 'assistant',
  content: string
): Promise<{ id: string } | null> {
  const { data, error } = await fromTable(supabase, DATABASE_TABLES.AI_MESSAGES)
    .insert({
      conversation_id: convId,
      role,
      content,
      tokens_used: Math.ceil(content.length / 4),
      cost_btc: 0,
      ...(role === 'assistant'
        ? {
            api_cost_btc: 0,
            creator_markup_btc: 0,
            model_used: LIVE_CALL_MODEL,
            metadata: { used_byok: true, spoken: true },
          }
        : {}),
    })
    .select('id')
    .single();
  if (error || !data) {
    logger.error('spoken line not stored', error, 'LiveCall');
    return null;
  }
  await fromTable(supabase, DATABASE_TABLES.AI_CONVERSATIONS)
    .update({ last_message_at: new Date().toISOString() })
    .eq('id', convId);
  return { id: (data as { id: string }).id };
}
