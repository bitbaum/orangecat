/**
 * A bot that writes first: the runner.
 *
 * Runs every routine whose time has come, as its owner, on the owner's own
 * key (routines-store.ts holds the row and the rules). The one cron route
 * that reaches a model besides the @cat mention worker, and for the same
 * reason: a person asked, by setting the routine, and it is their key, never
 * the platform's; `skipReason` keeps it that way whether or not anyone
 * remembers the rule.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { DATABASE_TABLES } from '@/config/database-tables';
import { ROUTES } from '@/config/routes';
import { NotificationService } from '@/lib/services/notifications';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { createApiKeyService } from '@/services/ai/api-key-service';
import { readOwnKey } from '@/services/ai/own-key';
import { sharedLokiOwnKeys } from '@/services/loki/shared-keys';
import { sendAiMessage } from '@/services/ai/sendMessage';
import { notifyOwnerViaLoki } from '@/services/loki/notify-owner';
import { logger } from '@/utils/logger';
import { ensureThread } from './thread';
import { nextRoutineRun, routineNotice, skipReason, type RoutineRow } from './routines-store';

const LOG = 'CompanionRoutines';
/** Shown in the list and the notification: the first breath of the reply. */
const NOTIFY_CHARS = 160;

/** People whose bots write at the same time; one person's own come one after another. */
const PEOPLE_AT_ONCE = 3;
/** No run is started after this long. What is left keeps its place for the next round. */
const START_WITHIN_MS = 8 * 60_000;

export interface RoutineRunResult {
  due: number;
  ran: number;
  skipped: number;
  errors: number;
}

/** What the owner is told, once, when a routine of theirs did not run. Pure. */
export function routineStoppedText(reason: 'needs_own_key' | 'failed', prompt: string): string {
  const which = `"${prompt.length > 50 ? `${prompt.slice(0, 49)}…` : prompt}"`;
  return reason === 'needs_own_key'
    ? `Your routine ${which} did not run: it needs your own AI key, and there is none that works.`
    : `Your routine ${which} did not work this time. It tries again at its next time.`;
}

/**
 * Run every routine whose time has come, as its owner, on the owner's own
 * key. Each one is moved to its next run first, by whoever gets there first, so
 * neither a crash nor two rounds at once can make a bot write twice; a run that
 * did not happen keeps its reason on the row, and its owner is told once.
 */
export async function runDueRoutines(
  admin: AnySupabaseClient,
  limit: number,
  now = new Date()
): Promise<RoutineRunResult> {
  const result: RoutineRunResult = { due: 0, ran: 0, skipped: 0, errors: 0 };
  const { data } = await fromTable(admin, DATABASE_TABLES.COMPANION_ROUTINES)
    .select('*')
    .eq('enabled', true)
    .lte('next_run_at', now.toISOString())
    .order('next_run_at', { ascending: true })
    .limit(limit);
  const rows = (data ?? []) as RoutineRow[];
  result.due = rows.length;
  const people = new Map<string, RoutineRow[]>();
  for (const row of rows) {
    people.set(row.user_id, [...(people.get(row.user_id) ?? []), row]);
  }
  const queue = [...people.values()];
  const began = Date.now();
  const worker = async () => {
    for (let mine = queue.shift(); mine; mine = queue.shift()) {
      for (const row of mine) {
        if (Date.now() - began > START_WITHIN_MS) {
          return;
        }
        const outcome = await runRoutine(admin, row, now);
        if (outcome) {
          result[outcome] += 1;
        }
      }
    }
  };
  await Promise.all(Array.from({ length: PEOPLE_AT_ONCE }, worker));
  return result;
}

/** One routine's run. Null when another round already took it. Never throws. */
async function runRoutine(
  admin: AnySupabaseClient,
  row: RoutineRow,
  now: Date
): Promise<'ran' | 'skipped' | 'errors' | null> {
  try {
    const next = nextRoutineRun(now, {
      timeLocal: row.time_local,
      zone: row.zone,
      everyHours: row.every_hours,
      dueAt: row.next_run_at,
    });
    const { data: claimed } = await fromTable(admin, DATABASE_TABLES.COMPANION_ROUTINES)
      .update({ next_run_at: next, updated_at: now.toISOString() })
      .eq('id', row.id)
      .eq('enabled', true)
      .eq('next_run_at', row.next_run_at)
      .select('id');
    if (!Array.isArray(claimed) || claimed.length === 0) {
      return null;
    }
    const hasOwnKey = (
      await readOwnKey(createApiKeyService(admin), row.user_id, () =>
        sharedLokiOwnKeys(admin, row.user_id)
      )
    ).hasByok;
    if (skipReason(hasOwnKey)) {
      await routineStopped(admin, row, 'needs_own_key');
      return 'skipped';
    }
    const conversationId = await ensureThread(admin, row);
    const sent = await sendAiMessage(
      admin as SupabaseClient,
      row.user_id,
      row.assistant_id,
      conversationId,
      row.prompt
    );
    if ('code' in sent) {
      logger.warn('routine turn failed', { id: row.id, code: sent.code }, LOG);
      await routineStopped(admin, row, 'failed');
      return 'errors';
    }
    await fromTable(admin, DATABASE_TABLES.COMPANION_ROUTINES)
      .update({
        last_run_at: now.toISOString(),
        skipped_reason: null,
        conversation_id: conversationId,
        updated_at: now.toISOString(),
      })
      .eq('id', row.id);
    const reply = String(sent.assistantMessage.content ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    const title = await botTitle(admin, row.assistant_id);
    await notifyRoutine(admin, row, title, reply);
    // The owner's own bots also reach his Telegram, through Loki (a no-op
    // for anyone else: Loki's gateway speaks only to its operator).
    await notifyOwnerViaLoki(
      row.user_id,
      routineNotice({
        routineId: row.id,
        assistantId: row.assistant_id,
        botTitle: title,
        reply,
        // One message per run: per day for a daily routine, per hour for
        // one that repeats through the day.
        day: now.toISOString().slice(0, row.every_hours ? 13 : 10),
      })
    );
    return 'ran';
  } catch (error) {
    logger.error('routine run failed', { id: row.id, error }, LOG);
    await routineStopped(admin, row, 'failed').catch(() => undefined);
    return 'errors';
  }
}

/**
 * Keep why it did not run, and tell the owner the first time. The same reason
 * the next morning is not news; a run that works clears it.
 */
async function routineStopped(
  admin: AnySupabaseClient,
  row: RoutineRow,
  reason: 'needs_own_key' | 'failed'
): Promise<void> {
  await fromTable(admin, DATABASE_TABLES.COMPANION_ROUTINES)
    .update({ skipped_reason: reason })
    .eq('id', row.id);
  if (row.skipped_reason === reason) {
    return;
  }
  const title = await botTitle(admin, row.assistant_id);
  await notifyRoutine(
    admin,
    row,
    title,
    routineStoppedText(reason, row.prompt),
    reason === 'needs_own_key' ? ROUTES.SETTINGS_AI : undefined
  );
}

async function botTitle(admin: AnySupabaseClient, assistantId: string): Promise<string> {
  const { data } = await fromTable(admin, DATABASE_TABLES.AI_ASSISTANTS)
    .select('title')
    .eq('id', assistantId)
    .maybeSingle();
  return String((data as { title?: string } | null)?.title ?? 'Your bot');
}

async function notifyRoutine(
  admin: AnySupabaseClient,
  row: RoutineRow,
  title: string,
  words: string,
  actionUrl: string = ROUTES.AI_ASSISTANTS.TALK_WITH(row.assistant_id)
): Promise<void> {
  await new NotificationService(admin).createNotification({
    recipientUserId: row.user_id,
    type: 'system',
    title,
    message: words.length > NOTIFY_CHARS ? `${words.slice(0, NOTIFY_CHARS - 1)}…` : words,
    actionUrl,
    metadata: { kind: 'companion_routine', assistantId: row.assistant_id },
  });
}
