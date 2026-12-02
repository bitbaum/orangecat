/**
 * Answering a mention in a private conversation.
 *
 * "@cat what do you think about this?" is the question worth supporting, and
 * the whole difficulty is the word "this": it means the conversation, not the
 * sentence. So the Cat reads a recent window of the thread and answers there,
 * as itself, in a message row like anyone else's.
 *
 * SCOPE OF THE READ is a product promise, not an implementation detail. The Cat
 * sees CAT_CONTEXT_MESSAGE_WINDOW recent messages of the conversation it was
 * tagged in, and nothing else — no other conversation, no history beyond the
 * window. Tagging is the consent, and it is consent to this much.
 */

import { CAT_CONTEXT_MESSAGE_WINDOW, CAT_DISPLAY_NAME, CAT_MENTION } from '@/config/cat-identity';
import { DATABASE_TABLES } from '@/config/database-tables';
import { isAloneWithCat } from '@/services/mentions/cat-direct';
import { catActs, guardUnbackedClaim } from '@/services/mentions/cat-acts';
import { catThinks } from '@/services/mentions/cat-think';
import {
  mediaForAgent,
  unheardWords,
  withMediaNote,
} from '@/features/messaging/server/attachment-media';
import { excerpt, replyOf } from '@/features/messaging/server/extras';
import { writeMessage } from '@/features/messaging/server/write-message';
import { sendCatReplyToTelegram, telegramMarkOf } from '@/services/loki/telegram-reply';
import { logger } from '@/utils/logger';
import type { SupabaseClient } from '@supabase/supabase-js';

/** What the Cat says when it cannot answer. Never silence — see below. */
export const CAT_FALLBACK_REPLY =
  "I couldn't work that one out just now — ask me again in a moment?";

/** What the Cat is told: tagged in other people's conversation, or written to directly. */
export function systemPrompt(direct: boolean): string {
  return [
    direct
      ? `You are ${CAT_DISPLAY_NAME}, the OrangeCat agent, in a conversation between you and one person.`
      : `You are ${CAT_DISPLAY_NAME}, the OrangeCat agent, replying inside someone's private conversation.`,
    direct
      ? 'Every message here is written to you. Answer their newest message, using the conversation for context.'
      : `You were tagged with ${CAT_MENTION}. Answer the question that was asked of you, using the conversation for context.`,
    'Be brief and concrete — this is a chat, not an essay. Two or three sentences unless asked for more.',
    'Never repeat the conversation back to them. Never mention that you are an AI model.',
    'If the question needs information you do not have, say so plainly and say what would answer it.',
    'Never say you did, changed or scheduled something unless a tool result in this turn says it was done.',
    'A voice message reads as its transcript in brackets; a photo you are shown is attached to the newest message.',
    'Plain text only. Do not write your name or a label in front of your answer.',
  ].join('\n');
}

export interface ConversationMessage {
  id?: string;
  sender_id: string;
  content: string;
  created_at: string;
  metadata?: Record<string, unknown> | null;
}

/**
 * Where a Cat answer records how far into the conversation it had read: the
 * newest message in the window it was given. One answer covers every message
 * up to that point, so a message it covered is never answered a second time.
 */
export const ANSWERED_THROUGH_KEY = 'answered_through';

/**
 * Has the Cat already answered this message, by an answer that had read it?
 *
 * The Cat answered the same question twice in a row (owner's phone,
 * 2026-11-15, a conversation with a person): two messages owed an answer —
 * two tags, or a tag and a follow-up — and each answer was written from the
 * whole window, so both answered the newest question. The queue was already
 * one row per message; what was missing is that one answer can pay several
 * rows. An answer from before this rule existed carries no mark: it counts as
 * having read what was written before it.
 */
export async function alreadyAnswered(
  admin: SupabaseClient,
  params: { conversationId: string; catId: string; sourceMessageId: string }
): Promise<boolean> {
  const { data: source } = await admin
    .from(DATABASE_TABLES.MESSAGES)
    .select('created_at')
    .eq('id', params.sourceMessageId)
    .maybeSingle();
  const askedAt = (source as { created_at?: string } | null)?.created_at;
  if (!askedAt) {
    return false;
  }
  const { data: answers } = await admin
    .from(DATABASE_TABLES.MESSAGES)
    .select('created_at, metadata')
    .eq('conversation_id', params.conversationId)
    .eq('sender_id', params.catId)
    .eq('is_deleted', false)
    .gt('created_at', askedAt)
    .order('created_at', { ascending: true })
    .limit(20);
  const asked = Date.parse(askedAt);
  return ((answers ?? []) as Array<{ created_at: string; metadata: unknown }>).some(answer => {
    const meta = (answer.metadata ?? {}) as Record<string, unknown>;
    const through = meta[ANSWERED_THROUGH_KEY];
    const read = typeof through === 'string' ? Date.parse(through) : Date.parse(answer.created_at);
    return Number.isFinite(read) && read >= asked;
  });
}

/**
 * Read the window the Cat is allowed to see, oldest-first for the prompt.
 */
export async function loadConversationContext(
  admin: SupabaseClient,
  conversationId: string
): Promise<ConversationMessage[]> {
  const { data, error } = await admin
    .from(DATABASE_TABLES.MESSAGES)
    .select('id, sender_id, content, created_at, metadata')
    .eq('conversation_id', conversationId)
    .eq('is_deleted', false)
    .order('created_at', { ascending: false })
    .limit(CAT_CONTEXT_MESSAGE_WINDOW);

  if (error || !data) {
    return [];
  }
  return (data as ConversationMessage[]).slice().reverse();
}

/** Render the window as a transcript, naming only the person who asked. */
export function buildPrompt(
  messages: ConversationMessage[],
  requesterId: string,
  catId: string,
  direct = false
): string {
  const lines = messages.map(m => {
    const who =
      m.sender_id === catId
        ? CAT_DISPLAY_NAME
        : m.sender_id === requesterId
          ? 'They'
          : 'Someone else';
    return `${who}: ${m.content}`;
  });
  return [
    'Conversation so far (oldest first):',
    lines.join('\n'),
    '',
    direct
      ? 'Reply to their most recent message.'
      : `Reply to the most recent message that tagged ${CAT_MENTION}.`,
  ].join('\n');
}

/**
 * Produce and post the Cat's answer.
 *
 * On the asker's own key first, from whichever provider they saved, and on
 * their free allowance otherwise (cat-think.ts): the Cat in Messages is paid
 * for exactly as a bot is. It is shown the photos of the message that asked
 * and of the one it replies to, and hears their voice notes.
 *
 * @returns true when a message was written. A failure to think is still
 *   answered — see CAT_FALLBACK_REPLY — because a tag that produces silence is
 *   indistinguishable from a broken feature, and this codebase has shipped that
 *   exact failure before.
 */
export async function replyToConversationMention(
  admin: SupabaseClient,
  params: {
    conversationId: string;
    requesterId: string;
    catId: string;
    /** The message that owes the answer. With it, one message gets at most one answer. */
    messageId?: string;
  }
): Promise<boolean> {
  const { conversationId, requesterId, catId, messageId } = params;

  // Paid already, by an answer that had read this message: nothing to write,
  // and nothing failed — the row is done.
  if (
    messageId &&
    // A check that cannot run must not silence the Cat: answering twice is
    // better than not answering, so a failed lookup counts as "not yet".
    (await alreadyAnswered(admin, { conversationId, catId, sourceMessageId: messageId }).catch(
      () => false
    ))
  ) {
    return true;
  }

  const context = await loadConversationContext(admin, conversationId);
  if (context.length === 0) {
    logger.warn('Cat tagged in a conversation it cannot read', { conversationId }, 'CatReply');
    return false;
  }

  // Alone with the person, nothing tagged it: every message is for the Cat.
  const direct = await isAloneWithCat(admin, conversationId, requesterId).catch(() => false);

  const asked =
    context.find(m => m.id !== undefined && m.id === params.messageId) ??
    [...context].reverse().find(m => m.sender_id === requesterId);
  const replyTo = asked?.metadata ? replyOf(asked.metadata) : null;
  const media = await mediaForAgent(admin, {
    window: context.map(m => m.id ?? '').filter(Boolean),
    focus: [asked?.id ?? '', replyTo?.id ?? ''],
    payerId: requesterId,
  }).catch(() => null);
  const window = context.map(m => ({
    ...m,
    content: withMediaNote(m.content, m.id ? media?.notes.get(m.id) : undefined),
  }));
  let prompt = buildPrompt(window, requesterId, catId, direct);
  if (replyTo) {
    const quoted = window.find(m => m.id === replyTo.id)?.content ?? excerpt(replyTo.body);
    const who =
      replyTo.sender_id === catId
        ? 'you'
        : replyTo.sender_id === requesterId
          ? 'they'
          : 'someone else';
    prompt += `\n\nTheir message replies to one ${who} wrote: "${quoted}". That message is what they are asking about.`;
  }

  const unheard =
    asked && !asked.content?.trim()
      ? media?.unheard.find(u => u.messageId === asked.id)
      : undefined;
  let reply = '';
  if (unheard) {
    reply = unheardWords(unheard.reason);
  } else {
    // Alone with the Cat, the person's own Cat acts for them: "reschedule to
    // 7pm" moves the entry (cat-acts.ts). null = this turn has no tools; it
    // is answered as before, and told it cannot claim a change.
    const acted = direct
      ? await catActs(admin, {
          requesterId,
          systemPrompt: systemPrompt(direct),
          prompt,
          message: asked?.content ?? '',
        }).catch(error => {
          logger.error(
            'Cat could not act from Messages',
            { conversationId, error: error instanceof Error ? error.message : String(error) },
            'CatReply'
          );
          return null;
        })
      : null;
    const thought = acted
      ? { reply: acted.reply }
      : await catThinks(admin, {
          requesterId,
          catId,
          systemPrompt: systemPrompt(direct),
          prompt,
          images: media?.images,
        }).catch(error => {
          logger.error(
            'Cat reply generation failed',
            { conversationId, error: error instanceof Error ? error.message : String(error) },
            'CatReply'
          );
          return null;
        });
    reply = thought ? ('reply' in thought ? thought.reply : thought.refusal) : '';
    // Without hands nothing changed this turn, whatever the model says.
    if (!acted) {
      reply = guardUnbackedClaim(reply, []);
    }
  }

  if (!reply) {
    reply = CAT_FALLBACK_REPLY;
  }

  await ensureCatIsParticipant(admin, conversationId, catId);
  // writeMessage, not sendMessage: the latter requires a signed-in user whose id
  // matches the sender, which is right for a person and impossible for a worker.
  // Going through it threw Unauthorized and the reply was silently lost.
  await writeMessage(admin, {
    conversationId,
    senderId: catId,
    content: reply,
    // `requested_by`: an agent's words are never unattributed in a shared
    // room — the thread shows "Cat · for <the person who tagged it>". Alone
    // with one person there is nobody else it could have answered for.
    metadata: {
      is_cat_reply: true,
      ...(direct ? {} : { requested_by: requesterId }),
      [ANSWERED_THROUGH_KEY]: context[context.length - 1]!.created_at,
    },
  });
  // Asked from the person's Telegram (through Loki): the answer goes back
  // there too. Best-effort — the answer above is already theirs in Messages.
  const mark = telegramMarkOf(asked?.metadata);
  if (mark) {
    await sendCatReplyToTelegram({ mark, conversationId, text: reply });
  }
  return true;
}

/**
 * Add the Cat to the conversation it was tagged in.
 *
 * It STAYS rather than answering and leaving, so a follow-up needs no second
 * tag and both people can see it is present — a participant row is what makes
 * the Cat visible in the header rather than a voice from nowhere. Anyone can
 * remove it the same way they would remove a person.
 */
async function ensureCatIsParticipant(
  admin: SupabaseClient,
  conversationId: string,
  catId: string
): Promise<void> {
  const { error } = await admin
    .from(DATABASE_TABLES.CONVERSATION_PARTICIPANTS)
    .upsert(
      { conversation_id: conversationId, user_id: catId, is_active: true },
      { onConflict: 'conversation_id,user_id' }
    );
  if (error) {
    // Not fatal: the message is written by the service role either way, and a
    // Cat that speaks without a participant row is better than one that stays
    // silent because bookkeeping failed.
    logger.warn(
      'Could not add the Cat as a participant',
      { conversationId, error: error.message },
      'CatReply'
    );
  }
}
