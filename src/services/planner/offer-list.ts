/**
 * Ask one of the person's bots which of their open to-dos it can take. It is
 * only asked, with no hands to use: nothing is started, changed or sent until
 * the person says yes to the card this leaves (take-list.ts).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { DATABASE_TABLES } from '@/config/database-tables';
import { STATUS } from '@/config/database-constants';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { sendAiMessage } from '@/services/ai/sendMessage';
import { handsFor } from '@/services/companions/hands-server';
import { ensureThread } from '@/services/companions/thread';
import { DELEGATE_ALLOWANCE_USED } from './delegate';
import { DELEGATE_REFUSALS, ownBot } from './hand-over';
import { LIST_BY_OTHERS_NOTE } from './others-words';
import { TAKE_LIST, TAKE_LIST_MAX, takeListSentence } from './take-list';
import { readTodos } from './todo-read';
import type { Todo } from './todo-shape';

type Listed = Pick<Todo, 'id' | 'title' | 'due_day' | 'notes'> & Partial<Pick<Todo, 'text_from'>>;

export interface OfferedTodo {
  id: string;
  title: string;
  /** What the bot said about it, in its own words. */
  why: string;
}

export type ListOffered =
  | {
      ok: true;
      botTitle: string;
      can: OfferedTodo[];
      cannot: OfferedTodo[];
      /** The card to say yes to; null when it can take none. */
      card: { id: string; sentence: string } | null;
      /** Open to-dos it was not asked about: with a bot already, or past the limit. */
      notAsked: number;
    }
  | { ok: false; reason: 'bot_not_found' | 'nothing_open' | 'allowance' | 'failed'; error: string };

const NO_ANSWER = 'It said nothing about this one.';

/** What the bot is asked. Pure. */
export function offerPrompt(list: readonly Listed[], abilities: readonly string[]): string {
  const line = (t: Listed, i: number) =>
    `${i + 1}. ${t.title.replace(/\s+/g, ' ')}${t.due_day ? ` (due ${t.due_day})` : ''}${
      t.notes ? `: ${t.notes.replace(/\s+/g, ' ').slice(0, 120)}` : ''
    }`;
  return [
    'This is what is open on my to-do list. Which of these could you do for me, all or a good part of it? Do not start any of them now.',
    list.map(line).join('\n'),
    ...(list.some(t => t.text_from === 'others' || t.text_from === 'bot')
      ? [LIST_BY_OTHERS_NOTE]
      : []),
    abilities.length
      ? `When you work on one you may use: ${abilities.join('; ')}. You can also write, think and research from what you know.`
      : 'When you work on one you can write, think and research from what you know. You have nothing else to use.',
    'All of this is on my list already, so adding a to-do, a reminder or a calendar entry for it is not doing it. Say no to what takes hands, legs or a phone call.',
    'Answer with one line for each number and nothing else, like this:\n1 yes: what you would do, in a few words\n2 no: why not, in a few words',
  ].join('\n\n');
}

/** The answer read back, one verdict per to-do. What it left out is said to be left out. Pure. */
export function readOffer(
  list: readonly Listed[],
  reply: string
): { can: OfferedTodo[]; cannot: OfferedTodo[] } {
  const verdicts = new Map<number, { yes: boolean; why: string }>();
  for (const line of reply.split('\n')) {
    const m = /^[\s*#-]*(\d{1,3})[\s.):*-]*(yes|no)\b[\s*:.,-]*(.*)$/i.exec(line);
    // The first word on a number stands: a later line may be the bot thinking aloud.
    if (m && !verdicts.has(Number(m[1]))) {
      verdicts.set(Number(m[1]), {
        yes: m[2].toLowerCase() === 'yes',
        why: m[3].trim().slice(0, 200),
      });
    }
  }
  const can: OfferedTodo[] = [];
  const cannot: OfferedTodo[] = [];
  list.forEach((t, i) => {
    const said = verdicts.get(i + 1);
    const row = { id: t.id, title: t.title, why: said ? said.why : NO_ANSWER };
    (said?.yes ? can : cannot).push(row);
  });
  return { can, cannot };
}

export async function offerList(
  admin: AnySupabaseClient,
  userId: string,
  assistantId: string,
  zone: string | null,
  send: typeof sendAiMessage = sendAiMessage
): Promise<ListOffered> {
  const bot = await ownBot(admin, userId, assistantId);
  if (!bot) {
    return { ok: false, reason: 'bot_not_found', error: DELEGATE_REFUSALS.bot_not_found };
  }
  const page = await readTodos(admin, userId, { zone, limit: 100 });
  if (!page) {
    return {
      ok: false,
      reason: 'failed',
      error: 'Your list could not be read. Try again in a moment.',
    };
  }
  // Somebody else's to-do is not this person's to give away.
  const free = page.todos.filter(
    t => t.editable && t.bot?.state !== 'working' && t.bot?.state !== 'needs_you'
  );
  const list = free.slice(0, TAKE_LIST_MAX);
  if (list.length === 0) {
    return {
      ok: false,
      reason: 'nothing_open',
      error: 'There is nothing on your list to give away.',
    };
  }
  const hands = await handsFor(admin, userId, assistantId);
  const conversationId = await ensureThread(admin, {
    conversation_id: null,
    assistant_id: assistantId,
    user_id: userId,
  });
  const sent = await send(
    admin as SupabaseClient,
    userId,
    assistantId,
    conversationId,
    offerPrompt(
      list,
      hands.allowed.map(h => h.action.name)
    ),
    undefined,
    undefined,
    { answerOnly: true }
  );
  if ('code' in sent) {
    return sent.code === 'RATE_LIMITED'
      ? { ok: false, reason: 'allowance', error: DELEGATE_ALLOWANCE_USED }
      : {
          ok: false,
          reason: 'failed',
          error: `${bot.title} did not answer. Nothing was handed over. Try again in a moment.`,
        };
  }
  const { can, cannot } = readOffer(list, String(sent.assistantMessage.content ?? ''));
  const card = can.length ? await askForYes(admin, userId, bot, conversationId, can) : null;
  return {
    ok: true,
    botTitle: bot.title,
    can,
    cannot,
    card,
    notAsked: page.total - list.length,
  };
}

/** One open offer per bot: the newest list is the one that counts. */
async function askForYes(
  admin: AnySupabaseClient,
  userId: string,
  bot: { id: string; title: string },
  conversationId: string,
  can: readonly OfferedTodo[]
): Promise<{ id: string; sentence: string }> {
  const cards = () => fromTable(admin, DATABASE_TABLES.CAT_PENDING_ACTIONS);
  await cards()
    .update({ status: STATUS.CAT_PENDING_ACTIONS.EXPIRED })
    .eq('user_id', userId)
    .eq('action_id', TAKE_LIST)
    .eq('conversation_id', conversationId)
    .eq('status', STATUS.CAT_PENDING_ACTIONS.PENDING);
  const sentence = takeListSentence(
    bot.title,
    can.map(t => t.title)
  );
  const { data, error } = await cards()
    .insert({
      user_id: userId,
      action_id: TAKE_LIST,
      category: 'context',
      parameters: { assistant_id: bot.id, task_ids: can.map(t => t.id) },
      description: sentence,
      conversation_id: conversationId,
    })
    .select('id')
    .single();
  if (error || !data) {
    throw new Error(`The offer could not be kept: ${error?.message ?? 'no row'}`);
  }
  return { id: (data as { id: string }).id, sentence };
}
