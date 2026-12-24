/**
 * The Cat keeps its routines: the runner.
 *
 * Runs on the routines timer (api/cron/companion-routines, every 15
 * minutes), beside the bots' routines. For each Cat routine whose time has
 * come in its owner's zone and that has not run today, it works out the
 * answer to the instruction and writes it as the Cat in the owner's
 * Messages (cat-dm.ts, as the morning digest is), and to the owner's
 * Telegram through Loki (a no-op for anyone else).
 *
 * The answer is worked out in code first, with the same steps a chat turn
 * takes (services/turn/in-code.ts): the weather, the bitcoin price, a sum,
 * the person's calendar and list. Only when code cannot answer is a model
 * asked, and then only on the person's OWN key: a free key is never spent on
 * a timer (budget rule 2026-09-25). Without one, the message says what the
 * routine needs and where to add a key; `skipReason(hasOwnKey)` keeps it so.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { SITE_URL } from '@/config/brand';
import { DATABASE_TABLES } from '@/config/database-tables';
import { ROUTES } from '@/config/routes';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { createApiKeyService } from '@/services/ai/api-key-service';
import { readOwnKey } from '@/services/ai/own-key';
import { generateReply } from '@/services/ai/sendMessage-internals';
import { skipReason } from '@/services/companions/routines-store';
import { notifyOwnerViaLoki } from '@/services/loki/notify-owner';
import { sharedLokiOwnKeys } from '@/services/loki/shared-keys';
import { ensureCatAccount } from '@/services/mentions/cat-account';
import { catRecord, plainReply } from '@/services/mentions/cat-think';
import { beforeModel } from '@/services/turn/in-code';
import { logger } from '@/utils/logger';
import { catWritesTo } from './cat-dm';
import { isRoutineDue, localDay, nextRoutineDue, scheduleWords } from './routine-schedule';
import { routineState, type CatRoutineRow } from './routines';

const LOG = 'CatRoutines';

export interface CatRoutineRunResult {
  due: number;
  ran: number;
  skipped: number;
  errors: number;
}

const ROUTINE_SYSTEM_PROMPT = [
  'You are the Cat, the OrangeCat agent. The person set a routine: at this time each day you do what it says and your answer is sent to them as a message.',
  'Do it now and give only the result: short, plain text, no greeting, no questions back.',
  'Use only what you are shown below or know for certain. Never invent a number, a price or a forecast; if something could not be read, say so in one sentence.',
].join('\n');

const base = () => SITE_URL.replace(/\/$/, '');

/** The routine's message: what it found, then what routine this is and where to change it. Pure. */
export function routineMessage(row: CatRoutineRow, answer: string): string {
  return [
    answer.trim(),
    '',
    `Your routine: "${row.instruction}", ${scheduleWords({ timeLocal: row.time_local, zone: row.zone, days: row.days })}.`,
    `To change or stop it, tell me in the Cat chat: ${base()}${ROUTES.AI_ASSISTANTS.TALK_CAT}`,
  ].join('\n');
}

/** What is said when only a model could answer and the person has no key of their own. Pure. */
export function needsOwnKeyText(): string {
  return `I could not do this one in code, and routines run on a model only with your own key, never the shared free one. Add a key at ${base()}${ROUTES.SETTINGS_AI} and it runs next time.`;
}

/** The answer to one routine: code first, a model on the person's own key only if needed. */
export async function answerRoutine(admin: AnySupabaseClient, row: CatRoutineRow): Promise<string> {
  const before = await beforeModel(admin, {
    userId: row.user_id,
    message: row.instruction,
    history: [],
    zone: row.zone,
    // A routine reads and answers; it never sets up another routine, writes
    // the calendar or sends mail.
    allowed: id => id !== 'routine_add',
    writeCalendar: false,
    email: false,
  });
  if (before?.fallback) {
    return before.fallback;
  }
  const keys = createApiKeyService(admin);
  const own = await readOwnKey(keys, row.user_id, () => sharedLokiOwnKeys(admin, row.user_id));
  if (skipReason(own.hasByok)) {
    return needsOwnKeyText();
  }
  const cat = await ensureCatAccount(admin as SupabaseClient);
  if (!cat) {
    return 'I could not do this one just now. I will try again at the next time.';
  }
  const result = await generateReply({
    ...own,
    requestedModel: undefined,
    assistant: catRecord(cat.id),
    systemPrompt: [ROUTINE_SYSTEM_PROMPT, before?.block].filter(Boolean).join('\n\n'),
    history: [],
    content: row.instruction,
  });
  if ('error' in result) {
    return 'I could not do this one just now: your model did not answer. I will try again at the next time.';
  }
  return plainReply(result.response.content) || 'Your model gave no answer this time.';
}

/**
 * Run every Cat routine whose time has come. Each is moved to its next run
 * before it is carried out, so a crash cannot make the Cat write twice, and
 * the message key carries the day, so a second run on one day writes nothing.
 */
export async function runDueCatRoutines(
  admin: AnySupabaseClient,
  limit: number,
  now = new Date()
): Promise<CatRoutineRunResult> {
  const result: CatRoutineRunResult = { due: 0, ran: 0, skipped: 0, errors: 0 };
  const { data, error } = await fromTable(admin, DATABASE_TABLES.CAT_ROUTINES)
    .select('*')
    .eq('enabled', true)
    .lte('next_run_at', now.toISOString())
    .order('next_run_at', { ascending: true })
    .limit(limit);
  if (error) {
    logger.error('cat routines could not be read', { error }, LOG);
    return { ...result, errors: 1 };
  }
  const rows = (data ?? []) as CatRoutineRow[];
  result.due = rows.length;
  for (const row of rows) {
    try {
      const due = isRoutineDue(routineState(row), now);
      const next = nextRoutineDue(now, {
        timeLocal: row.time_local,
        zone: row.zone,
        days: row.days,
      });
      const { data: claimed } = await fromTable(admin, DATABASE_TABLES.CAT_ROUTINES)
        .update({
          next_run_at: next,
          ...(due ? { last_run_at: now.toISOString() } : {}),
          updated_at: now.toISOString(),
        })
        .eq('id', row.id)
        // Two rounds can be under way at once: only the first to move it runs it.
        .eq('next_run_at', row.next_run_at)
        .select('id');
      if (!Array.isArray(claimed) || claimed.length === 0) {
        continue;
      }
      if (!due) {
        // Already ran today, or too late to be worth sending: the next one is set.
        result.skipped += 1;
        continue;
      }
      const answer = await answerRoutine(admin, row);
      const day = localDay(now, row.zone);
      const sent = await catWritesTo(
        admin as SupabaseClient,
        row.user_id,
        routineMessage(row, answer),
        `cat-routine:${row.id}:${day}`,
        'cat_routine'
      );
      if (sent === 'already') {
        result.skipped += 1;
        continue;
      }
      if (sent === 'failed') {
        result.errors += 1;
        logger.warn('cat routine could not be written', { id: row.id }, LOG);
        continue;
      }
      await notifyOwnerViaLoki(row.user_id, {
        source: 'cat',
        title: row.instruction.slice(0, 140),
        body: answer,
        action: { label: 'Open Messages', path: ROUTES.MESSAGES },
        urgency: 'today',
        key: `cat-routine:${row.id}:${day}`,
      });
      result.ran += 1;
    } catch (err) {
      result.errors += 1;
      logger.error('cat routine failed', { id: row.id, err }, LOG);
    }
  }
  return result;
}
