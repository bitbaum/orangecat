/**
 * Handing a task over: one of the person's own bots is given the task, works
 * on it with the hands its owner allowed, and reports back on the task.
 *
 * It runs as a routine runs (services/companions/routines.ts): as the owner,
 * on the owner's own AI key when they have one, else on the free daily
 * allowance any chat with the bot uses, in the bot's own thread,
 * where the whole answer and every step it took can be read. The task keeps
 * who has it, how that stands, and the first lines of what came back.
 *
 * One turn is rarely the whole of it. A bot that asks for a yes or starts work
 * in Loki has not reported anything yet, so the task says what it waits for
 * and the bot gets its next turn when that comes (hand-over.ts holds
 * everything between turns). After HAND_OVER_TURNS it stops and says what is left.
 *
 * A robot is the same handover with different hands: once Loki runs
 * machines, a robot is an assignee here like a bot is, and nothing on the
 * task changes shape.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { sendAiMessage } from '@/services/ai/sendMessage';
import { ensureThread } from '@/services/companions/thread';
import { logger } from '@/utils/logger';
import {
  claimNextTask,
  ownBot,
  settleTurn,
  tellOwner,
  turnStands,
  type HandOverOutcome,
  type HandOverTask,
} from './hand-over';
import { passOnEarlyAnswer } from './hand-over-answers';
import { endForeignQueue } from './hand-over-sweep';
import { FINISHED_MARK, HAND_OVER_TURNS, STUCK_MARK, readTurnEnd } from './hand-over-shape';
import { NEWS_BY_OTHERS_NOTE, TASK_BY_OTHERS_NOTE } from './others-words';
import { readWordsFrom } from './result';
import { withdrawQuestion } from './withdraw-question';

const LOG = 'PlannerDelegate';
/** Turns taken in one go before the next request or the job carries on. */
const TURNS_AT_ONCE = 25;

/** The task's note when the free daily allowance ran out before the bot's turn. */
export const DELEGATE_ALLOWANCE_USED =
  'Today’s free AI allowance is used up, so it could not work on it. Send it again tomorrow, or add your own AI key under Settings → AI.';
const COULD_NOT_RUN = 'It could not be run just now. Hand it over again in a moment.';

/** How the bot is asked to end a turn, so the task never says "reported" for work half done. */
const HOW_TO_END = `End your answer with ${FINISHED_MARK} when nothing is left for you to do, or with ${STUCK_MARK} when you cannot go on without me. Write neither while you still have a step to take.`;

const LAST_TURN =
  'This is your last turn on this task. Do not start anything new: say what you did, and exactly what is left for me to do.';

/** What the bot is told when it neither finished nor said that it cannot go on. */
export const GO_ON = `Go on with the task. If nothing is left for you to do, tell me briefly what came of it. ${HOW_TO_END}`;

type Worded = Pick<HandOverTask, 'words_from'>;
/** The person's own words, or what their Cat wrote down for them. Unknown is not. Pure. */
const ownWords = (task: Worded) => ['me', 'cat'].includes(readWordsFrom(task.words_from));

/** What the bot is asked. Pure. */
export function delegatePrompt(
  task: Pick<HandOverTask, 'id' | 'title' | 'description' | 'due_date' | 'words_from'>
) {
  return [
    `I am handing you this task from my to-do list: "${task.title}".`,
    task.description ? `Details: ${task.description}` : null,
    ownWords(task) ? null : TASK_BY_OTHERS_NOTE,
    task.due_date ? `It is due ${task.due_date.slice(0, 10)}.` : null,
    'Do as much of it as you can now with what you are allowed to use. Then tell me, briefly: what you did, what the result is, and exactly what is left for me to do. If you cannot do any of it, say what you would need.',
    HOW_TO_END,
    `[task_id: ${task.id}]`,
  ]
    .filter(Boolean)
    .join('\n');
}

/** What the bot is told at the start of this turn. Pure. */
export function turnPrompt(task: HandOverTask): string {
  const first = !task.delegate_next;
  const asked = first
    ? delegatePrompt(task)
    : task.delegate_next === GO_ON
      ? GO_ON
      : [
          `About the task "${task.title}" I handed you.`,
          ...(ownWords(task) ? [] : [TASK_BY_OTHERS_NOTE]),
          task.delegate_next,
          NEWS_BY_OTHERS_NOTE,
          `Go on with the task from here. ${HOW_TO_END}`,
        ].join('\n\n');
  return task.delegate_turns >= HAND_OVER_TURNS && !first ? `${asked}\n\n${LAST_TURN}` : asked;
}

type Sent = Awaited<ReturnType<typeof sendAiMessage>>;

/** What a turn that was answered leaves on the task. Pure. */
export function outcomeOf(
  task: Pick<HandOverTask, 'delegate_turns' | 'delegate_next'>,
  sent: Exclude<Sent, { code: string }>,
  now: Date
): HandOverOutcome {
  const { words, end } = readTurnEnd(String(sent.assistantMessage.content ?? ''));
  const said = words || 'It answered with nothing.';
  if (sent.pendingAction) {
    return {
      state: 'needs_you',
      note: said,
      waits: {
        kind: 'yes',
        action: sent.pendingAction.id,
        sentence: sent.pendingAction.description,
        until: sent.pendingAction.expiresAt,
      },
    };
  }
  if (sent.waitingRuns?.length) {
    return {
      state: 'working',
      note: said,
      waits: { kind: 'run', runs: sent.waitingRuns, since: now.toISOString() },
    };
  }
  if (end === 'finished') {
    return { state: 'reported', note: `Finished. ${said}` };
  }
  if (end === 'stuck') {
    return { state: 'reported', note: `It cannot go on by itself. ${said}` };
  }
  if (task.delegate_turns >= HAND_OVER_TURNS) {
    return {
      state: 'reported',
      note: `It stopped after ${HAND_OVER_TURNS} turns. ${said}`,
    };
  }
  // It was already asked once whether anything is left, and did nothing more.
  if (task.delegate_next === GO_ON && !sent.steps) {
    return { state: 'reported', note: `It did not say whether it is finished. ${said}` };
  }
  return { state: 'working', note: said, next: GO_ON };
}

interface TurnTaken {
  outcome: HandOverOutcome;
  /** The day's free allowance is used up: the others in the queue cannot run either. */
  allowanceUsed: boolean;
}

async function takeTurn(
  admin: AnySupabaseClient,
  task: HandOverTask,
  assistantId: string,
  send: typeof sendAiMessage,
  now: Date
): Promise<TurnTaken> {
  const failed = (note: string, allowanceUsed = false): TurnTaken => ({
    outcome: {
      state: 'failed',
      // What an earlier turn found is not lost because this one could not run.
      note: task.delegate_note ? `${note} Before that: ${task.delegate_note}` : note,
    },
    allowanceUsed,
  });
  try {
    const conversationId = await ensureThread(admin, {
      conversation_id: task.delegate_conversation_id,
      assistant_id: assistantId,
      user_id: task.created_by,
    });
    const sent = await send(
      admin as SupabaseClient,
      task.created_by,
      assistantId,
      conversationId,
      turnPrompt(task),
      undefined,
      undefined,
      {
        taskId: task.id,
        ...(readWordsFrom(task.words_from) === 'others' ? { othersWords: true } : {}),
        stillWanted: () => turnStands(admin, task),
      }
    );
    if ('code' in sent) {
      logger.warn('delegated task turn failed', { taskId: task.id, code: sent.code }, LOG);
      return sent.code === 'RATE_LIMITED'
        ? failed(DELEGATE_ALLOWANCE_USED, true)
        : failed(COULD_NOT_RUN);
    }
    return { outcome: outcomeOf(task, sent, now), allowanceUsed: false };
  } catch (error) {
    logger.error('delegated task failed', { taskId: task.id, error }, LOG);
    return failed(COULD_NOT_RUN);
  }
}

/** The owner's notice for a turn that left something for them, or null while the bot goes on. Pure. */
function noticeOf(outcome: HandOverOutcome, botTitle: string, title: string) {
  if (outcome.state === 'working') {
    return null;
  }
  return outcome.state === 'needs_you' && outcome.waits?.kind === 'yes'
    ? { title: `${botTitle} needs your yes · ${title}`, message: outcome.waits.sentence }
    : { title: `${botTitle} · ${title}`, message: outcome.note };
}

export interface AdvanceOptions {
  send?: typeof sendAiMessage;
  clock?: () => Date;
}

/**
 * Work through a bot's queue, one task after another, until nothing is ready
 * or somebody else is already doing it. Never throws: it runs after the
 * request has answered, with nobody to catch it. Returns the turns taken.
 */
export async function advanceBot(
  admin: AnySupabaseClient,
  userId: string,
  assistantId: string,
  { send = sendAiMessage, clock = () => new Date() }: AdvanceOptions = {}
): Promise<number> {
  let turns = 0;
  try {
    const bot = await ownBot(admin, userId, assistantId);
    if (!bot) {
      await endForeignQueue(admin, userId, assistantId);
      return 0;
    }
    let allowanceNotice: Parameters<typeof tellOwner>[1] | null = null;
    let notStarted = 0;
    while (turns < TURNS_AT_ONCE) {
      const task = await claimNextTask(admin, userId, assistantId, clock());
      if (!task) {
        break;
      }
      if (allowanceNotice) {
        // The rest of the queue would each ask, be refused and send its own
        // notice. They are ended here with one.
        await settleTurn(admin, task, { state: 'failed', note: DELEGATE_ALLOWANCE_USED });
        notStarted += 1;
        continue;
      }
      turns += 1;
      const taken = await takeTurn(admin, task, assistantId, send, clock());
      const stands = await settleTurn(admin, task, taken.outcome);
      const { waits } = taken.outcome;
      if (!stands) {
        // Taken back, or given to another bot, while it worked: what it asked is not asked any more.
        await withdrawQuestion(admin, userId, waits, clock());
      } else if (waits?.kind === 'yes' && (await passOnEarlyAnswer(admin, userId, waits.action))) {
        continue;
      }
      const notice = stands ? noticeOf(taken.outcome, bot.title, task.title) : null;
      const told = notice && { userId, assistantId, taskId: task.id, ...notice };
      if (told && taken.allowanceUsed) {
        allowanceNotice = told;
      } else if (told) {
        await tellOwner(admin, told);
      } else if (taken.allowanceUsed) {
        break;
      }
    }
    if (allowanceNotice) {
      const others = notStarted === 1 ? 'One more task' : `${notStarted} more tasks`;
      await tellOwner(admin, {
        ...allowanceNotice,
        message: notStarted
          ? `${others} could not be started either. ${allowanceNotice.message}`
          : allowanceNotice.message,
      });
    }
  } catch (error) {
    logger.error('bot could not be advanced', { assistantId, error }, LOG);
  }
  return turns;
}
