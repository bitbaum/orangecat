/**
 * Companion routines cron route.
 *
 * Schedule: systemd timer `orangecat-cron@companion-routines.timer` on
 * bitbaum, every 15 minutes. Runs every routine whose time has come, as its
 * owner, on the owner's own key (services/companions/routines.ts); a person
 * without a key of their own gets a skipped run with the reason, never a
 * turn on the free chain.
 *
 * The Cat's own routines run on the same tick (services/cat/routine-runner.ts):
 * answered in code first, a model only on the owner's own key, delivered to
 * the owner's Messages.
 *
 * So do the tasks a person handed to a bot that can go on: the work in Loki
 * they waited for is over, or a restart lost their turn
 * (services/planner/hand-over-loki.ts, delegate.ts). A person asked for those by
 * handing the task over, at most HAND_OVER_TURNS turns each; without a key of
 * their own they come out of that person's free daily allowance and stop with it.
 *
 * It answers at once and works afterwards: a dozen routines take longer than
 * the caller waits, and the ones at the end used to be cut off with it.
 */

import { after } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { runDueRoutines } from '@/services/companions/routines';
import { runDueCatRoutines } from '@/services/cat/routine-runner';
import { advanceBot } from '@/services/planner/delegate';
import { botsWithWork, readWaitedRuns } from '@/services/planner/hand-over-loki';
import { CRON } from '@/constants/cron';
import { logger } from '@/utils/logger';
import { apiSuccess, apiUnauthorized } from '@/lib/api/standardResponse';
import { verifyCronSecret } from '@/lib/api/cronAuth';

export const dynamic = 'force-dynamic';
export const maxDuration = 600;

const LOG = 'CronCompanionRoutines';

async function goOnWithHandOvers(admin: AnySupabaseClient) {
  const ended = await readWaitedRuns(admin, CRON.BATCH_SIZE);
  let turns = 0;
  for (const { userId, assistantId } of await botsWithWork(admin, CRON.BATCH_SIZE)) {
    turns += await advanceBot(admin, userId, assistantId);
  }
  return { ended, turns };
}

/** Each part on its own: one that breaks does not take the others with it. */
async function part<T>(name: string, work: Promise<T>): Promise<T | null> {
  try {
    return await work;
  } catch (error) {
    logger.error(`${name} crashed`, { error }, LOG);
    return null;
  }
}

export async function GET(request: Request) {
  if (!verifyCronSecret(request)) {
    return apiUnauthorized();
  }
  const admin = createAdminClient() as unknown as AnySupabaseClient;
  after(async () => {
    const [bots, cat, handOvers] = await Promise.all([
      part('companion routines', runDueRoutines(admin, CRON.BATCH_SIZE)),
      part('cat routines', runDueCatRoutines(admin, CRON.BATCH_SIZE)),
      part('hand-overs', goOnWithHandOvers(admin)),
    ]);
    logger.warn('companion routines run', { bots, cat, handOvers }, LOG);
  });
  return apiSuccess({ started: true });
}
