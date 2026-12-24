/**
 * "Give my list to <bot>": the bot says which open to-dos it can take, and one
 * yes hands it those. What it said is kept as a card like any other question,
 * so it shows wherever things wait for a yes; this is what that yes does.
 *
 * Reaches no model. Asking the bot is offer-list.ts.
 */
import { DATABASE_TABLES } from '@/config/database-tables';
import { STATUS } from '@/config/database-constants';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import type { ActionResult } from '@/services/cat/action-types';
import { recordCardOutcome } from '@/services/companions/outcomes';
import { DELEGATE_REFUSALS, ownBot, startDelegation, type DelegateRefusal } from './hand-over';

/** Not an action a model can ask for: only offer-list.ts makes this card. */
export const TAKE_LIST = 'take_todos';
/** The most one yes hands over. */
export const TAKE_LIST_MAX = 25;

export interface ListOffer {
  id: string;
  parameters: Record<string, unknown> | null;
  expires_at: string;
}

const todos = (n: number) => (n === 1 ? '1 to-do' : `${n} to-dos`);

/** What the card says a yes does. Pure. */
export function takeListSentence(botTitle: string, titles: readonly string[]): string {
  const named = titles
    .slice(0, 5)
    .map(t => `"${t}"`)
    .join(', ');
  const more = titles.length > 5 ? ` and ${titles.length - 5} more` : '';
  return `Give ${botTitle} ${todos(titles.length)}: ${named}${more}. It takes them one by one, and still asks before anything that reaches other people or costs money.`;
}

/**
 * The yes: each to-do goes into the bot's queue in the order it had. The card
 * is taken first, so two taps hand nothing over twice.
 */
export async function takeList(
  admin: AnySupabaseClient,
  userId: string,
  offer: ListOffer,
  now: Date = new Date()
): Promise<{ result: ActionResult; bots: string[] }> {
  const failed = (error: string, claimed = false) => ({
    result: { success: false, actionId: TAKE_LIST, status: 'failed' as const, error, claimed },
    bots: [],
  });
  const { data: taken } = await fromTable(admin, DATABASE_TABLES.CAT_PENDING_ACTIONS)
    .update({ status: STATUS.CAT_PENDING_ACTIONS.CONFIRMED, confirmed_at: now.toISOString() })
    .eq('id', offer.id)
    .eq('user_id', userId)
    .eq('status', STATUS.CAT_PENDING_ACTIONS.PENDING)
    .gt('expires_at', now.toISOString())
    .select('id');
  if (!Array.isArray(taken) || taken.length === 0) {
    return failed('This was already answered, or it is too old. Give the list again.');
  }
  const assistantId = String(offer.parameters?.assistant_id ?? '');
  const ids = Array.isArray(offer.parameters?.task_ids)
    ? offer.parameters.task_ids
        .filter((id): id is string => typeof id === 'string')
        .slice(0, TAKE_LIST_MAX)
    : [];
  const bot = await ownBot(admin, userId, assistantId);
  if (!bot || ids.length === 0) {
    return failed('That bot is not one of yours any more, so nothing was handed over.', true);
  }
  let given = 0;
  const refused = new Set<DelegateRefusal>();
  for (const [i, id] of ids.entries()) {
    // A millisecond apart, so the queue keeps the order of the list.
    const at = new Date(now.getTime() + i);
    const started = await startDelegation(admin, userId, id, assistantId, at);
    if (started.ok) {
      given += 1;
    } else {
      refused.add(started.refusal);
    }
  }
  const left = ids.length - given;
  const why = [...refused].map(r => DELEGATE_REFUSALS[r]).join(' ');
  const line = [
    given
      ? `${bot.title} has ${todos(given)} and takes them one by one.`
      : 'Nothing was handed over.',
    left ? `${todos(left)} could not be handed over. ${why}` : '',
  ]
    .filter(Boolean)
    .join(' ');
  const result: ActionResult = {
    success: given > 0,
    actionId: TAKE_LIST,
    status: given ? 'completed' : 'failed',
    claimed: true,
    ...(given ? { data: { displayMessage: line } } : { error: line }),
  };
  await recordCardOutcome(admin, userId, offer.id, result);
  return { result, bots: given ? [assistantId] : [] };
}
