/**
 * What a hand-over waited for has come: the person's yes or no, or the end of
 * work in Loki. The bot gets its next turn, or it ends there. How a hand-over
 * is queued, run and settled is hand-over.ts; the same rules hold here: nothing
 * reaches a model, and every query names the owner.
 */
import { DATABASE_TABLES } from '@/config/database-tables';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { keptAnswerOf } from '@/services/cat/kept-answer';
import {
  delegateNote,
  HAND_OVER_COLUMNS,
  tasksTable,
  tellOwner,
  type HandOverTask,
} from './hand-over';
import { HAND_OVER_TURNS, waitOf, type HandOverWait, type WaitedRun } from './hand-over-shape';

/** What a bot is told about work it waited for: enough to go on with, not a whole transcript. */
const NEWS_MAX = 6000;

/**
 * What it waited for has come: the bot gets its next turn, told `news`; or,
 * with its turns used up, the task says what came and that this was the end.
 * 'missed' when somebody else moved the task first.
 */
async function goOn(
  admin: AnySupabaseClient,
  task: HandOverTask,
  news: string,
  told: string
): Promise<'goes_on' | 'over' | 'missed'> {
  const over = (task.delegate_turns ?? 0) >= HAND_OVER_TURNS;
  const note = over
    ? `${told} The bot has used its ${HAND_OVER_TURNS} turns on this. Hand it over again if something is left.`
    : told;
  const { data } = await tasksTable(admin)
    .update({
      delegate_state: over ? 'reported' : 'working',
      delegate_note: delegateNote(note),
      delegate_waits: null,
      delegate_next: over ? null : news.slice(0, NEWS_MAX),
      delegate_turn_at: null,
      current_status: over ? 'idle' : 'in_progress',
    })
    .eq('id', task.id)
    .eq('created_by', task.created_by)
    .eq('updated_at', task.updated_at)
    .select('id');
  const moved = Array.isArray(data) && data.length > 0;
  if (moved && over && task.delegate_assistant_id) {
    await tellOwner(admin, {
      userId: task.created_by,
      assistantId: task.delegate_assistant_id,
      taskId: task.id,
      title: task.title,
      message: note,
    });
  }
  return !moved ? 'missed' : over ? 'over' : 'goes_on';
}

/** This person's tasks that wait on something, with what they wait for. */
async function waitingTasks(
  admin: AnySupabaseClient,
  userId: string
): Promise<Array<{ task: HandOverTask; waits: HandOverWait }>> {
  const { data } = await tasksTable(admin)
    .select(HAND_OVER_COLUMNS)
    .eq('created_by', userId)
    .in('delegate_state', ['working', 'needs_you'])
    .not('delegate_waits', 'is', null)
    .limit(200);
  return ((data ?? []) as HandOverTask[]).flatMap(task => {
    const waits = waitOf(task.delegate_waits);
    return waits ? [{ task, waits }] : [];
  });
}

/** What the person answered to a bot's question, and what came of it. */
export type Answered =
  { yes: true; ok: boolean; line: string; runs: readonly WaitedRun[] } | { yes: false };

/**
 * The person said yes or no to what a hand-over waited for. Yes: it ran, and
 * the bot goes on with the result, or waits for the work in Loki it started.
 * No: nothing was done, and it ends there, because going on without what it
 * asked for would be the bot deciding for them. Returns the bots with a turn to take.
 */
export async function answerHandOvers(
  admin: AnySupabaseClient,
  userId: string,
  actionId: string,
  answered: Answered
): Promise<string[]> {
  const bots = new Set<string>();
  // Read again when the to-do was changed in between: the answer is given once.
  for (let round = 0; round < 3; round++) {
    if (!(await answerRound(admin, userId, actionId, answered, bots))) {
      break;
    }
  }
  return [...bots];
}

/** One look at what waits for this answer. True when something was missed. */
async function answerRound(
  admin: AnySupabaseClient,
  userId: string,
  actionId: string,
  answered: Answered,
  bots: Set<string>
): Promise<boolean> {
  let missed = false;
  for (const { task, waits } of await waitingTasks(admin, userId)) {
    if (waits.kind !== 'yes' || waits.action !== actionId || !task.delegate_assistant_id) {
      continue;
    }
    if (!answered.yes) {
      await tasksTable(admin)
        .update({
          delegate_state: 'reported',
          delegate_note: delegateNote(`You said no, so this was not done: ${waits.sentence}`),
          delegate_waits: null,
          delegate_next: null,
          current_status: 'idle',
        })
        .eq('id', task.id)
        .eq('created_by', userId)
        .eq('delegate_state', 'needs_you');
      continue;
    }
    if (answered.ok && answered.runs.length) {
      await tasksTable(admin)
        .update({
          delegate_state: 'working',
          delegate_note: delegateNote(answered.line),
          delegate_waits: {
            kind: 'run',
            runs: [...answered.runs],
            since: new Date().toISOString(),
          } satisfies HandOverWait,
          current_status: 'in_progress',
        })
        .eq('id', task.id)
        .eq('created_by', userId)
        .eq('delegate_state', 'needs_you');
      continue;
    }
    const news = answered.ok
      ? `I said yes to: ${waits.sentence}\nIt ran. What came back: ${answered.line}`
      : `I said yes to: ${waits.sentence}\nIt did not go through: ${answered.line}`;
    const went = await goOn(admin, task, news, answered.line);
    missed ||= went === 'missed';
    if (went === 'goes_on') {
      bots.add(task.delegate_assistant_id);
    }
  }
  return missed;
}

/**
 * The question can be answered before the turn that asked it has written that
 * it waits: it shows wherever things wait the moment it is asked. Then the
 * answer found nobody waiting, and is passed on here. False when it is still open.
 */
export async function passOnEarlyAnswer(
  admin: AnySupabaseClient,
  userId: string,
  actionId: string
): Promise<boolean> {
  const { data } = await fromTable(admin, DATABASE_TABLES.CAT_PENDING_ACTIONS)
    .select('outcome')
    .eq('id', actionId)
    .eq('user_id', userId)
    .maybeSingle();
  const kept = keptAnswerOf((data as { outcome?: unknown } | null)?.outcome);
  if (!kept) {
    return false;
  }
  await answerHandOvers(
    admin,
    userId,
    actionId,
    kept.answer === 'yes'
      ? { yes: true, ok: kept.ok, line: kept.sentence, runs: [] }
      : { yes: false }
  );
  return true;
}

/**
 * A run in Loki ended. Every task of this person that waited for it crosses it
 * off; one with nothing left to wait for goes on. Returns the bots with a turn to take.
 */
export async function runEnded(
  admin: AnySupabaseClient,
  userId: string,
  run: { runId: string; line: string }
): Promise<string[]> {
  const bots = new Set<string>();
  // Read again when a row changed in between: two runs of one task can end together.
  for (let round = 0; round < 3; round++) {
    let missed = false;
    for (const { task, waits } of await waitingTasks(admin, userId)) {
      if (waits.kind !== 'run' || !waits.runs.some(r => r.runId === run.runId)) {
        continue;
      }
      const left = waits.runs.filter(r => r.runId !== run.runId);
      const news = [task.delegate_next, run.line].filter(Boolean).join('\n\n');
      if (left.length) {
        const { data } = await tasksTable(admin)
          .update({
            delegate_waits: { ...waits, runs: left },
            delegate_next: news.slice(0, NEWS_MAX),
          })
          .eq('id', task.id)
          .eq('created_by', userId)
          .eq('updated_at', task.updated_at)
          .select('id');
        missed ||= !(Array.isArray(data) && data.length);
      } else {
        const went = await goOn(admin, task, news, run.line);
        missed ||= went === 'missed';
        if (went === 'goes_on' && task.delegate_assistant_id) {
          bots.add(task.delegate_assistant_id);
        }
      }
    }
    if (!missed) {
      break;
    }
  }
  return [...bots];
}
