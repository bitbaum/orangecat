/**
 * A person's yes or no to what one of their bots, or the Cat, asked.
 *
 * One rule for wherever they answer: the card in the bot's chat, the to-do,
 * the "Waiting for you" list, a program outside. Yes: it runs once, what came
 * of it is written into the thread it was asked in and on the to-do, and a bot
 * that waited goes on. No: nothing runs, and both say so.
 *
 * It returns the bots with a turn to take instead of taking it: a turn asks a
 * model for minutes, and the person's answer must not wait for that.
 */
import { DATABASE_TABLES } from '@/config/database-tables';
import { STATUS } from '@/config/database-constants';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { outcomeLine, outcomeParts, recordCardOutcome } from '@/services/companions/outcomes';
import { runsStarted } from '@/services/companions/work-loop';
import { answerHandOvers } from '@/services/planner/hand-over-answers';
import { TAKE_LIST, takeList } from '@/services/planner/take-list';
import { logger } from '@/utils/logger';
import { createActionExecutor } from './action-executor';
import type { ActionResult } from './action-types';
import { keepAnswer, undoIn } from './kept-answer';

const LOG = 'AnswerWaiting';

interface Asked {
  id: string;
  user_id: string;
  action_id: string;
  description: string | null;
  parameters: Record<string, unknown> | null;
  expires_at: string;
}

export interface WhoAnswers {
  /**
   * The person's own client. A yes runs an action, and the actions count on the
   * database refusing what is not this person's, so it is never the service
   * role; a program outside brings a client made for the person
   * (auth/clientAsPerson.ts). Null when there is none: then no action runs. A
   * no and a list for a bot name the person in every query and need none.
   */
  supabase: AnySupabaseClient | null;
  /** For the bot's side of it: the hand-over is moved on by the server. */
  admin: AnySupabaseClient;
  userId: string;
}

async function openQuestion(who: WhoAnswers, id: string): Promise<Asked | null> {
  const { data } = await fromTable(who.supabase ?? who.admin, DATABASE_TABLES.CAT_PENDING_ACTIONS)
    .select('id, user_id, action_id, description, parameters, expires_at')
    .eq('id', id)
    .eq('user_id', who.userId)
    .eq('status', STATUS.CAT_PENDING_ACTIONS.PENDING)
    .maybeSingle();
  return (data as Asked | null) ?? null;
}

/** What the yes did, kept on the question for whoever asks again. */
function keepYes(who: WhoAnswers, id: string, result: ActionResult, description: string) {
  const { text, url } = outcomeParts(result, description);
  const undo = undoIn((result.data as { undo?: unknown } | null | undefined)?.undo);
  return keepAnswer(who.admin, who.userId, id, {
    answer: 'yes',
    ok: result.success,
    sentence: text,
    url,
    undo: result.success ? undo : null,
  });
}

/** Yes. `bots`: whoever has a turn to take now. */
export async function answerYes(
  who: WhoAnswers,
  actorId: string,
  id: string
): Promise<{ result: ActionResult; bots: string[] }> {
  const { supabase, admin, userId } = who;
  const asked = await openQuestion(who, id);
  if (asked?.action_id === TAKE_LIST) {
    const taken = await takeList(admin, userId, asked);
    if (taken.result.claimed) {
      await keepYes(who, id, taken.result, asked.description ?? '');
    }
    return taken;
  }
  // Decided by the question as it was read just now, not by what the caller
  // read before: a person can change their own row in between.
  if (!supabase) {
    return {
      result: {
        success: false,
        actionId: asked?.action_id ?? '',
        status: 'failed',
        claimed: false,
      },
      bots: [],
    };
  }
  const result = await createActionExecutor(supabase).confirmPendingAction(userId, actorId, id);
  // A card proposed in a bot's thread leaves its outcome there, so what the
  // bot did is readable where it was asked for (never fails the confirm).
  // Only the tap that ran it writes: a second one would say it had expired.
  if (!result.claimed) {
    return { result, bots: [] };
  }
  await keepYes(who, id, result, asked?.description ?? '');
  await recordCardOutcome(supabase, userId, id, result);
  const bots = await answerHandOvers(admin, userId, id, {
    yes: true,
    ok: result.success,
    line: outcomeLine(result, asked?.description ?? ''),
    runs: runsStarted(result.data),
  }).catch(error => {
    logger.error('hand-over not moved on after a yes', { id, error }, LOG);
    return [];
  });
  return { result, bots };
}

/** No. False when there was nothing to say no to any more. */
export async function answerNo(who: WhoAnswers, id: string, reason?: string): Promise<boolean> {
  const { admin, userId } = who;
  const supabase = who.supabase ?? admin;
  const asked = await openQuestion(who, id);
  // A yes from somewhere else can come first. Then it ran, and nothing here may say it did not.
  if (!asked || !(await createActionExecutor(supabase).rejectPendingAction(userId, id, reason))) {
    return false;
  }
  const line = `You said no, so this was not done: ${asked.description ?? 'what it asked for'}`;
  await keepAnswer(admin, userId, id, {
    answer: 'no',
    ok: true,
    sentence: line,
    url: null,
    undo: null,
  });
  await recordCardOutcome(supabase, userId, id, {
    success: false,
    actionId: asked.action_id,
    status: 'denied',
    error: line,
  });
  await answerHandOvers(admin, userId, id, { yes: false }).catch(error =>
    logger.error('hand-over not ended after a no', { id, error }, LOG)
  );
  return true;
}
