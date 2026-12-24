/**
 * Everything that waits for one person's yes, wherever it was asked: by one
 * of their bots or by the Cat, about a to-do or in a chat. The to-do page, the
 * Cat's page and the number in the navigation all read this one list. Reaches
 * no model.
 */
import { DATABASE_TABLES } from '@/config/database-tables';
import { STATUS } from '@/config/database-constants';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { yesDoes } from '@/services/cat/yes-does';
import { waitOf } from './hand-over-shape';

/** More than this is not a list anybody answers; the newest come first. */
export const WAITING_MAX = 50;

export interface WaitingItem {
  /** The card to answer. */
  id: string;
  /** Exactly what a yes does. */
  sentence: string;
  /** After this it is no longer asked. */
  until: string;
  /** Who asks; null for the Cat. */
  bot: { id: string; title: string } | null;
  /** The to-do it is for, when it was handed over. */
  todo: { id: string; title: string } | null;
  /** A yes also lets it ask for this kind of thing from now on. */
  alsoAllows: boolean;
  askedAt: string;
  /** What a yes does, in our words and not in those of whoever asks. */
  yesDoes: string;
  /** A yes sends, publishes or pays. */
  reachesOthers: boolean;
}

interface Card {
  id: string;
  action_id: string;
  parameters: unknown;
  created_at: string;
  description: string | null;
  expires_at: string;
  conversation_id: string | null;
  grant_on_confirm: boolean | null;
}

export async function readWaiting(
  supabase: AnySupabaseClient,
  userId: string,
  now: Date = new Date()
): Promise<WaitingItem[]> {
  const { data, error } = await fromTable(supabase, DATABASE_TABLES.CAT_PENDING_ACTIONS)
    .select(
      'id, action_id, parameters, description, expires_at, conversation_id, grant_on_confirm, created_at'
    )
    .eq('user_id', userId)
    .eq('status', STATUS.CAT_PENDING_ACTIONS.PENDING)
    .gt('expires_at', now.toISOString())
    .order('created_at', { ascending: false })
    .limit(WAITING_MAX);
  if (error) {
    throw error;
  }
  const cards = (data ?? []) as Card[];
  if (cards.length === 0) {
    return [];
  }
  const threads = [...new Set(cards.flatMap(c => (c.conversation_id ? [c.conversation_id] : [])))];
  const [{ data: talks }, { data: tasks }] = await Promise.all([
    threads.length
      ? fromTable(supabase, DATABASE_TABLES.AI_CONVERSATIONS)
          .select('id, assistant_id')
          .eq('user_id', userId)
          .in('id', threads)
      : Promise.resolve({ data: [] }),
    fromTable(supabase, DATABASE_TABLES.TASKS)
      .select('id, title, delegate_waits')
      .eq('created_by', userId)
      .eq('delegate_state', 'needs_you')
      .limit(200),
  ]);
  const botOfThread = new Map(
    ((talks ?? []) as Array<{ id: string; assistant_id: string }>).map(t => [t.id, t.assistant_id])
  );
  // The bots of the person's own threads, whoever made them.
  const botIds = [...new Set(botOfThread.values())];
  const { data: bots } = botIds.length
    ? await fromTable(supabase, DATABASE_TABLES.AI_ASSISTANTS).select('id, title').in('id', botIds)
    : { data: [] };
  const titles = new Map(
    ((bots ?? []) as Array<{ id: string; title: string | null }>).map(b => [b.id, b.title])
  );
  const todoOfCard = new Map<string, { id: string; title: string }>();
  for (const t of (tasks ?? []) as Array<{ id: string; title: string; delegate_waits: unknown }>) {
    const waits = waitOf(t.delegate_waits);
    if (waits?.kind === 'yes') {
      todoOfCard.set(waits.action, { id: t.id, title: t.title });
    }
  }
  return cards.map(card => {
    const botId = card.conversation_id ? botOfThread.get(card.conversation_id) : undefined;
    const alsoAllows = card.grant_on_confirm === true;
    const does = yesDoes(card.action_id, card.parameters, { alsoAllows });
    return {
      id: card.id,
      sentence: card.description ?? '',
      until: card.expires_at,
      bot: botId ? { id: botId, title: titles.get(botId) || 'Your bot' } : null,
      todo: todoOfCard.get(card.id) ?? null,
      alsoAllows,
      askedAt: card.created_at,
      yesDoes: does.sentence,
      reachesOthers: does.reachesOthers,
    };
  });
}
