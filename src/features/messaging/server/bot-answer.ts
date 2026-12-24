/**
 * A bot answers in Messages (ADR-0015, D3 and D4).
 *
 * Separate from ./bot-seats.ts because this file reaches a model and that one
 * must not: only the send route imports this.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { CAT_CONTEXT_MESSAGE_WINDOW, CAT_DISPLAY_NAME, isCatUsername } from '@/config/cat-identity';
import { DATABASE_TABLES } from '@/config/database-tables';
import { BOT_ROUND_MAX_TURNS, botsMayTalk } from '@/config/messages-bots';
import { createAdminClient } from '@/lib/supabase/admin';
import { fromTable } from '@/lib/supabase/untyped';
import { decideConversationAccess } from '@/services/companions/access';
import { companionAnswer } from '@/services/companions/answer';
import { enqueueMention } from '@/services/mentions/queue';
import { logger } from '@/utils/logger';
import { MAX_BOTS_PER_MESSAGE, namedBots, spokenTo } from '../lib/named-bots';
import { ownBotAnswer } from './own-bot-answer';
import {
  mediaForAgent,
  mediaOfMessages,
  transcribeAttachment,
  unheardWords,
  withMediaNote,
} from './attachment-media';
import { seatsOfAccounts } from './bot-seats';
import { excerpt, replyOf } from './extras';
import { writeMessage } from './write-message';

/** What a bot says when it could not answer. Never silence: a message that
 *  gets nothing back cannot be told from a broken feature. */
export const BOT_FALLBACK_REPLY = 'I could not answer that just now. Send it again in a moment.';

/** The scene a companion is told when it sits in a conversation in Messages. */
export function messagesScene(definition: string | undefined): string {
  return [
    definition?.trim() ?? '',
    'You are in a direct conversation with one person in OrangeCat Messages.',
    'Answer as yourself, in the first person. This is a chat: be brief unless asked for more.',
    'Plain text only. Do not write a name or a label in front of your answer.',
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** The scene for a conversation of several people, where a bot was named. */
export function groupScene(
  definition: string | undefined,
  about: { name: string; asker: string; others: readonly string[] }
): string {
  return [
    definition?.trim() ?? '',
    `You are ${about.name}, in a group conversation in OrangeCat Messages with ${about.others.join(', ')}.`,
    `${about.asker} named you in the newest message. Answer ${about.asker}; the others read it too.`,
    'Each line of the conversation starts with the name of who wrote it.',
    'Speak only as yourself, in the first person, briefly. Never write a line for anybody else.',
    'Plain text only. Do not write your own name or a label in front of your answer.',
  ]
    .filter(Boolean)
    .join('\n\n');
}

/**
 * A conversation's window as a transcript for the bot: its own lines are the
 * assistant's, everyone else's the user's. Messages of only files read as
 * what they are, so the bot is not handed an empty line.
 *
 * With `names`, every line that is not the bot's own starts with who wrote
 * it: in a group the bot has to know which person said what.
 */
export function transcriptForSeat(
  messages: ReadonlyArray<{ sender_id: string; content: string | null }>,
  seatUserId: string,
  names?: ReadonlyMap<string, string>
): Array<{ role: 'user' | 'assistant'; content: string }> {
  return messages
    .map(m => {
      const words = (m.content ?? '').trim();
      const own = m.sender_id === seatUserId;
      return {
        role: own ? ('assistant' as const) : ('user' as const),
        content:
          !own && names && words ? `${names.get(m.sender_id) ?? 'Someone'}: ${words}` : words,
      };
    })
    .filter(line => line.content.length > 0);
}

interface Seat {
  userId: string;
  /** Null once the companion was deleted. */
  assistantId: string | null;
  name: string;
  /** When it was added: a bot in a group reads from here on (ADR-0015 D6). */
  joinedAt: string | null;
}

interface Room {
  /** Every bot in the conversation. */
  bots: Seat[];
  /** The bots this message is owed an answer from, in the order to answer. */
  owed: Seat[];
  /** One person and one bot: every message is answered, and it is private. */
  direct: boolean;
  names: Map<string, string>;
  /** The Cat's account, when the Cat is in this conversation. */
  catId: string | null;
}

/**
 * Who a message is owed an answer from (ADR-0015 D3).
 *
 * One person and one bot: that bot, always. More than two voices: the bots
 * the message names, at most MAX_BOTS_PER_MESSAGE. A bot's own line is never
 * owed an answer, so two bots cannot keep each other talking: that is
 * stricter than D3's bounded round, and it costs nothing to loosen later.
 *
 * Null when nobody here answers: no bot and no Cat, or the sender is one.
 */
async function roomOf(
  admin: SupabaseClient,
  conversationId: string,
  senderId: string,
  content: string
): Promise<Room | null> {
  const { data } = await fromTable(admin, DATABASE_TABLES.CONVERSATION_PARTICIPANTS)
    .select('user_id, joined_at')
    .eq('conversation_id', conversationId)
    .eq('is_active', true);
  const members = (data ?? []) as Array<{ user_id: string; joined_at: string | null }>;
  const ids = members.map(m => m.user_id);
  const seats = await seatsOfAccounts(admin, ids);
  const { data: profiles } = await fromTable(admin, DATABASE_TABLES.PROFILES)
    .select('id, name, username')
    .in('id', ids);
  const names = new Map<string, string>();
  let catId: string | null = null;
  for (const p of (profiles ?? []) as Array<{
    id: string;
    name: string | null;
    username: string | null;
  }>) {
    names.set(p.id, p.name?.trim() || p.username || 'Someone');
    if (isCatUsername(p.username)) {
      catId = p.id;
    }
  }
  if ((seats.size === 0 && !catId) || seats.has(senderId) || senderId === catId) {
    return null;
  }
  const bots: Seat[] = members
    .filter(m => seats.has(m.user_id))
    .map(m => ({
      userId: m.user_id,
      assistantId: seats.get(m.user_id) ?? null,
      name: names.get(m.user_id) ?? 'The bot',
      joinedAt: m.joined_at,
    }));
  const others = ids.filter(id => id !== senderId);
  const direct = others.length === 1 && bots.length === 1;
  return { bots, owed: direct ? bots : namedBots(content, bots), direct, names, catId };
}

/**
 * The words of a voice message that has no typed words, when someone here
 * could be the one it is spoken to. Uncounted (see transcribeAttachment): it
 * is made to listen for a name, and kept for whoever asks for it next.
 */
async function spokenWords(
  admin: SupabaseClient,
  messageId: string,
  senderId: string
): Promise<string> {
  const media = (await mediaOfMessages(admin, [messageId])).get(messageId) ?? [];
  const words: string[] = [];
  for (const row of media) {
    if (row.kind !== 'audio') {
      continue;
    }
    const heard = await transcribeAttachment(admin, row, senderId, { uncounted: true });
    if (heard.ok && heard.text) {
      words.push(heard.text);
    }
  }
  return words.join(' ');
}

/** What a bot says in place of an answer it could not give. */
function refusalWords(error: { code: string; message?: string }, name: string): string {
  if (error.message) {
    return error.message;
  }
  return error.code === 'INSUFFICIENT_CREDITS'
    ? `${name} charges per message and your Cat Credits do not cover this one.`
    : BOT_FALLBACK_REPLY;
}

async function answerOne(
  admin: SupabaseClient,
  params: {
    conversationId: string;
    senderId: string;
    seat: Seat;
    room: Room;
    messageId: string | null;
    /** Who named this bot, when it was another bot (a round, see botsMayTalk). */
    namedBy?: string;
  }
): Promise<string | null> {
  const { conversationId, senderId, seat, room, messageId } = params;
  const { name } = seat;

  let query = fromTable(admin, DATABASE_TABLES.MESSAGES)
    .select('id, sender_id, content, created_at, metadata')
    .eq('conversation_id', conversationId)
    .eq('is_deleted', false);
  if (!room.direct && seat.joinedAt) {
    // In company a bot reads from the moment it was added, not what was said
    // before it came (ADR-0015 D6).
    query = query.gte('created_at', seat.joinedAt);
  }
  const { data: rows } = await query
    .order('created_at', { ascending: false })
    .limit(CAT_CONTEXT_MESSAGE_WINDOW);
  const window = (
    (rows ?? []) as Array<{
      id: string;
      sender_id: string;
      content: string | null;
      metadata: Record<string, unknown> | null;
    }>
  )
    .slice()
    .reverse();
  const asked = window.find(row => row.id === messageId) ?? window[window.length - 1];
  const replyTo = asked ? replyOf(asked.metadata) : null;

  // Photos and voice notes of the message that asked and the one it answers
  // are shown and heard; the rest of the window reads what is already known.
  const media = await mediaForAgent(admin, {
    window: window.map(row => row.id),
    focus: [asked?.id ?? '', replyTo?.id ?? ''],
    payerId: senderId,
  });
  const transcript = transcriptForSeat(
    window.map(row => ({
      sender_id: row.sender_id,
      content: withMediaNote(row.content, media.notes.get(row.id)),
    })),
    seat.userId,
    room.direct ? undefined : room.names
  );
  const last = transcript[transcript.length - 1];
  if (!last || last.role !== 'user') {
    // Nothing to answer.
    return null;
  }
  if (replyTo) {
    // "Answer this later": a reply that names the bot hands it the message
    // being answered, even when that one is older than the window.
    const quoted = await quotedLine(admin, conversationId, replyTo.id, media.notes);
    if (quoted) {
      const who =
        replyTo.sender_id === seat.userId
          ? 'you'
          : (room.names.get(replyTo.sender_id) ?? 'someone');
      last.content = `(In reply to ${who}: ${quoted})\n${last.content}`;
    }
  }
  const unheard =
    asked && !asked.content?.trim() ? media.unheard.find(u => u.messageId === asked.id) : undefined;

  let refusal: { code: string; message?: string } | null = null;
  if (unheard) {
    // A voice message with nothing heard is not answered as if it were empty.
    refusal = { code: 'UNHEARD', message: unheardWords(unheard.reason) };
  } else if (!seat.assistantId) {
    // Its companion was deleted: say so, in its place.
    refusal = { code: 'NOT_FOUND', message: `${name} is not here any more.` };
  } else if (!room.direct) {
    // In a group, somebody other than the bot's owner may name it. A private
    // bot answers its owner only, and says so instead of saying nothing.
    const { data: companion } = await fromTable(admin, DATABASE_TABLES.AI_ASSISTANTS)
      .select('status, is_public, user_id')
      .eq('id', seat.assistantId)
      .maybeSingle();
    const access = companion
      ? decideConversationAccess(
          companion as { status: string | null; is_public: boolean | null; user_id: string },
          senderId
        )
      : null;
    if (!access?.allowed) {
      refusal = {
        code: 'NOT_FOUND',
        message: `${name} answers only the person who brought it into this conversation.`,
      };
    }
  }

  let reply = '';
  let settle: ((messageId: string) => Promise<void>) | null = null;
  const own =
    !refusal && room.direct && seat.assistantId
      ? await ownBotAnswer(admin, senderId, seat.assistantId, {
          content: last.content,
          images: media.images,
        })
      : null;
  if (own && 'refusal' in own) {
    refusal = own.refusal;
  } else if (own) {
    reply = own.reply;
  } else if (!refusal && seat.assistantId) {
    const asker = params.namedBy ?? room.names.get(senderId) ?? 'Someone';
    const answer = await companionAnswer({
      supabase: admin,
      userId: senderId,
      assistantId: seat.assistantId,
      name,
      history: transcript.slice(0, -1),
      content: last.content,
      images: media.images.length > 0 ? media.images : undefined,
      // What the asker told this bot in private stays out of a group.
      recall: room.direct,
      scene: room.direct
        ? messagesScene
        : definition =>
            groupScene(definition, {
              name,
              asker,
              others: [...room.names.entries()]
                .filter(([id]) => id !== seat.userId)
                .map(([, who]) => who),
            }),
    });
    if ('error' in answer) {
      refusal = answer.error;
    } else {
      reply = answer.content.trim() || BOT_FALLBACK_REPLY;
      settle = answer.settle;
    }
  }
  if (refusal) {
    reply = refusalWords(refusal, name);
    logger.warn('A bot could not answer', { conversationId, code: refusal.code }, 'BotSeats');
  }

  const writtenId = await writeMessage(admin, {
    conversationId,
    senderId: seat.userId,
    content: reply,
    // In company an agent's words say whom they were for: the thread shows
    // "Bot · for <the person who named it>".
    metadata: room.direct ? { is_bot_reply: true } : { is_bot_reply: true, requested_by: senderId },
  });
  if (settle) {
    await settle(writtenId);
  }
  // Written either way; only an answer, not a refusal, can hand a line on.
  return refusal ? '' : reply;
}

/**
 * The bots a bot's answer hands the next line to, in a round. Never itself,
 * never more than the turns left. Pure.
 */
export function nextInRound<T extends { userId: string; name: string }>(
  reply: string,
  speaker: T,
  bots: readonly T[],
  turnsLeft: number
): T[] {
  if (turnsLeft <= 0) {
    return [];
  }
  return namedBots(
    reply,
    bots.filter(bot => bot.userId !== speaker.userId)
  ).slice(0, turnsLeft);
}

/** The message being answered, as the bot is told it, or null. */
async function quotedLine(
  admin: SupabaseClient,
  conversationId: string,
  messageId: string,
  notes: ReadonlyMap<string, string>
): Promise<string | null> {
  const { data } = await fromTable(admin, DATABASE_TABLES.MESSAGES)
    .select('content')
    .eq('id', messageId)
    .eq('conversation_id', conversationId)
    .eq('is_deleted', false)
    .maybeSingle();
  if (!data) {
    return null;
  }
  const words = withMediaNote(
    excerpt((data as { content: string | null }).content ?? ''),
    notes.get(messageId)
  );
  return words ? `"${words}"` : null;
}

/**
 * Answer a message a person just sent, from every bot it is owed an answer
 * from (see `roomOf`).
 *
 * Runs after the person's message is stored and their request has been
 * answered. On the asker's own key or their free allowance, at each
 * companion's price (ADR-0015 D4). A failure to think is still answered, in
 * words: a limit reached says so with its way out, anything else is the
 * fallback line.
 *
 * A voice message with no typed words is listened to when someone here could
 * be the one it is spoken to: a bot named at its opening answers, and so does
 * the Cat ("Cat, what do you think?").
 *
 * @returns how many messages were written.
 */
export async function answerAsBot(
  admin: SupabaseClient,
  params: {
    conversationId: string;
    senderId: string;
    content: string;
    messageId?: string;
    /** Seats the message called in from the @ menu: owed an answer whatever the words say. */
    called?: readonly string[];
  }
): Promise<number> {
  const { conversationId, senderId, content } = params;
  const messageId = params.messageId ?? null;
  let written = 0;
  try {
    const room = await roomOf(admin, conversationId, senderId, content);
    if (!room) {
      return 0;
    }
    for (const seatId of params.called ?? []) {
      const seat = room.bots.find(bot => bot.userId === seatId);
      if (seat && !room.owed.some(owed => owed.userId === seatId)) {
        room.owed.push(seat);
      }
    }
    room.owed = room.owed.slice(0, MAX_BOTS_PER_MESSAGE);
    const aloneWithCat = room.catId !== null && room.bots.length === 0 && room.names.size === 2;
    if (!content.trim() && messageId && !room.direct && !aloneWithCat) {
      const spoken = await spokenWords(admin, messageId, senderId);
      if (spoken) {
        const callable = [
          ...room.bots,
          ...(room.catId ? [{ userId: room.catId, name: CAT_DISPLAY_NAME }] : []),
        ];
        const called = spokenTo(spoken, callable);
        for (const one of called) {
          if (one.userId === room.catId) {
            // The Cat answers from its own queue, as it does an @cat.
            await enqueueMention(admin, {
              sourceType: 'message',
              sourceId: messageId,
              requesterId: senderId,
              conversationId,
            });
          } else if (!room.owed.some(seat => seat.userId === one.userId)) {
            room.owed.push(one as Seat);
          }
        }
        room.owed = room.owed.slice(0, MAX_BOTS_PER_MESSAGE);
      }
    }
    // One after the other, so each bot reads what the one before it said.
    // With bots allowed to talk (off: see config/messages-bots.ts), a bot that
    // names another hands it the next line, up to BOT_ROUND_MAX_TURNS lines.
    const queue: Array<{ seat: Seat; namedBy?: string }> = room.owed.map(seat => ({ seat }));
    const mayTalk = botsMayTalk() && !room.direct;
    while (queue.length > 0 && written < BOT_ROUND_MAX_TURNS) {
      const { seat, namedBy } = queue.shift()!;
      try {
        const said = await answerOne(admin, {
          conversationId,
          senderId,
          seat,
          room,
          messageId: namedBy ? null : messageId,
          namedBy,
        });
        if (said === null) {
          continue;
        }
        written += 1;
        if (mayTalk && said) {
          const left = BOT_ROUND_MAX_TURNS - written - queue.length;
          for (const next of nextInRound(said, seat, room.bots, left)) {
            queue.push({ seat: next, namedBy: seat.name });
          }
        }
      } catch (error) {
        logger.error(
          'Bot answer failed',
          {
            conversationId,
            bot: seat.userId,
            error: error instanceof Error ? error.message : String(error),
          },
          'BotSeats'
        );
      }
    }
  } catch (error) {
    logger.error(
      'Could not work out which bot to ask',
      { conversationId, error: error instanceof Error ? error.message : String(error) },
      'BotSeats'
    );
  }
  return written;
}

/** `answerAsBot` for the send route: on the service role, never throwing. */
export function answerAfterSend(
  conversationId: string,
  senderId: string,
  content: string,
  messageId?: string,
  called?: readonly string[]
): Promise<number> {
  return answerAsBot(createAdminClient(), { conversationId, senderId, content, messageId, called });
}
