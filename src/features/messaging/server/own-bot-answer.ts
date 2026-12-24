/**
 * An owner writes to their own bot in Messages: the same bot, with the same
 * abilities, as in its own chat (BOT-05). It used to answer here with words
 * only, so "put milk on my list" was agreed to and not done.
 *
 * The turn runs in the bot's own thread, where its memory, its steps and its
 * questions already live; what it said comes back to Messages. Only the owner
 * in a conversation of two gets this. Anybody else, and any group, gets the
 * answer without abilities (services/companions/answer.ts).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { DATABASE_TABLES } from '@/config/database-tables';
import { ROUTES } from '@/config/routes';
import { SITE_ORIGIN } from '@/config/site-origin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { sendAiMessage } from '@/services/ai/sendMessage';
import type { ChatImage } from '@/services/cat/chat-images';
import { visibleReply } from '@/services/companions/memory-lines';
import { ensureThread } from '@/services/companions/thread';

export type OwnBotAnswer = { reply: string } | { refusal: { code: string; message?: string } };

/** What it asks before it goes on, and where the answer is given. Pure. */
export function askedInMessages(sentence: string, assistantId: string): string {
  const chat = `${SITE_ORIGIN}${ROUTES.AI_ASSISTANTS.TALK_WITH(assistantId)}`;
  return `I need your yes for this: ${sentence}\nSay yes or no here: ${chat}`;
}

/** Null when the writer does not own this bot: then it has no abilities. */
export async function ownBotAnswer(
  admin: SupabaseClient,
  senderId: string,
  assistantId: string,
  said: { content: string; images: ChatImage[] }
): Promise<OwnBotAnswer | null> {
  const { data } = await fromTable(admin, DATABASE_TABLES.AI_ASSISTANTS)
    .select('user_id')
    .eq('id', assistantId)
    .maybeSingle();
  if ((data as { user_id: string } | null)?.user_id !== senderId) {
    return null;
  }
  const thread = await ensureThread(admin as unknown as AnySupabaseClient, {
    conversation_id: null,
    assistant_id: assistantId,
    user_id: senderId,
  });
  const turn = await sendAiMessage(
    admin,
    senderId,
    assistantId,
    thread,
    said.content,
    undefined,
    said.images.length ? said.images : undefined
  );
  if ('code' in turn) {
    return { refusal: turn };
  }
  const words = visibleReply(String(turn.assistantMessage.content ?? '')).trim();
  const asked = turn.pendingAction
    ? askedInMessages(turn.pendingAction.description, assistantId)
    : '';
  return { reply: [words, asked].filter(Boolean).join('\n\n') };
}
