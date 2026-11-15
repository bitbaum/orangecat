/**
 * What every bot turn does in code, before and after the model: one pipeline
 * for the Cat (cat/chat-orchestrator.ts), the person's own bots
 * (ai/sendMessage.ts) and the fleet bots (api/ai-assistants/fleet/[slug]/ask).
 *
 * The model is only the brain. A plain instruction to put something in the
 * calendar, "email me this", a sum, the bitcoin price and a plain ask about
 * the person's calendar, list or mail are carried out here, so a weak model
 * cannot get them wrong and a strong one cannot skip them. Each bot path
 * differs only in what it may reach (`allowed`, `write`), never in the steps.
 *
 * Order: a routine ask, else a calendar write, else an email ask, else the reads. A write is not
 * also read for, and an email ask is about the answer, not the calendar.
 */

import type { AnySupabaseClient } from '@/lib/supabase/types';
import { preReadForTurn } from '@/services/connectors/pre-read';
import {
  emailReply,
  emailSubject,
  emailStep,
  emailToSelf,
  type EmailIntent,
} from '@/services/mail/email-from-chat';
import { writeCalendarFromChat } from '@/services/planner/chat-write';
import { routineAsk, routineAskNote } from '@/services/cat/routine-schedule';

export interface TurnInput {
  userId: string;
  /** This turn's words. */
  message: string;
  /** The conversation before (and possibly including) this turn. */
  history: ReadonlyArray<{ role: string; content: unknown }>;
  /** The zone the person's browser sent, for times when they set none. */
  zone?: string | null;
  /**
   * Which of the person's own hands this bot may use (`calendar_read`,
   * `tasks_read`, `gmail_read`). Omitted: all of them (the Cat). A sum and
   * the bitcoin price are worked out for every bot; they reach nothing private.
   */
  allowed?: (handId: string) => boolean;
  /** May this bot write to the person's calendar? Default: as `allowed('calendar_add')`. */
  writeCalendar?: boolean;
  /** May this bot email the person (only ever their own address)? Default true. */
  email?: boolean;
  /** The bot's name, for the subject of a mail it sends. Default: the Cat. */
  botName?: string;
}

export interface BeforeModel {
  /** What goes in front of the model, as a system note. */
  block: string;
  /** What was done or read, for the check that the answer says only that. */
  evidence: string[];
  /** The answer to show when no model answers: what was done or read, plainly. */
  fallback: string | null;
  /** The thing asked for is already done; a model only says so. */
  done: boolean;
  /** "Email me a summary of X": mail the model's answer when it is written. */
  mailAfter: EmailIntent | null;
}

/** Everything the turn does in code before the model. Null: nothing to do. Never throws. */
export async function beforeModel(
  supabase: AnySupabaseClient,
  input: TurnInput
): Promise<BeforeModel | null> {
  const may = input.allowed ?? (() => true);
  // "Every morning at 8, send me the weather" sets up a routine. It is not a
  // calendar entry, not "email me", not a question to answer now, and not a
  // project (live, 2026-11-15, the Cat proposed a project "Daily Zu…").
  const routine = may('routine_add') ? routineAsk(input.message) : null;
  if (routine) {
    return {
      block: routineAskNote(routine),
      evidence: [],
      fallback: null,
      done: false,
      mailAfter: null,
    };
  }
  const writeCalendar = input.writeCalendar ?? may('calendar_add');
  const written = writeCalendar
    ? await writeCalendarFromChat(supabase, input.userId, input.message, input.zone)
    : null;
  if (written) {
    return {
      block: written.block,
      evidence: written.evidence,
      fallback: written.reply,
      done: true,
      mailAfter: null,
    };
  }
  const mail =
    input.email === false
      ? null
      : await emailStep(input.userId, input.message, input.history, input.botName);
  if (mail?.kind === 'done') {
    return {
      block: mail.block,
      evidence: mail.evidence,
      fallback: mail.reply,
      done: true,
      mailAfter: null,
    };
  }
  if (mail) {
    return { block: mail.block, evidence: [], fallback: null, done: false, mailAfter: mail.intent };
  }
  const read = await preReadForTurn(supabase, input.userId, input.message, {
    allowed: may,
    zone: input.zone,
  });
  return read
    ? {
        block: read.block,
        evidence: read.evidence,
        fallback: read.plain,
        done: false,
        mailAfter: null,
      }
    : null;
}

/**
 * After the model: "email me a summary of X" sends the answer just written to
 * the person's own address, and the answer says whether it went. Returns the
 * answer to store and show.
 */
export async function afterModel(
  userId: string,
  before: BeforeModel | null,
  turn: { answer: string; question: string; botName: string }
): Promise<string> {
  const answer = turn.answer.trim();
  if (!before?.mailAfter || !answer) {
    return turn.answer;
  }
  const outcome = await emailToSelf(userId, before.mailAfter, {
    subject: emailSubject(turn.question, turn.botName),
    body: answer,
    botName: turn.botName,
  });
  return `${answer}\n\n${emailReply(outcome)}`;
}
