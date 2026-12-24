/**
 * Task reminders cron route.
 *
 * Schedule: systemd timer `orangecat-cron@task-reminders.timer` on bitbaum,
 * every 5 minutes. Sends each reminder that fell due an in-app notification,
 * once (services/planner/reminders.ts), and ends the hand-overs that would
 * otherwise say "working" for ever (services/planner/hand-over.ts). No model is
 * called.
 */

import { createAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { sweepHandOvers } from '@/services/planner/hand-over-sweep';
import { sendDueReminders } from '@/services/planner/reminders';
import { CRON } from '@/constants/cron';
import { logger } from '@/utils/logger';
import { apiSuccess, apiError, apiUnauthorized } from '@/lib/api/standardResponse';
import { verifyCronSecret } from '@/lib/api/cronAuth';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: Request) {
  if (!verifyCronSecret(request)) {
    return apiUnauthorized();
  }
  try {
    const admin = createAdminClient() as unknown as AnySupabaseClient;
    const result = await sendDueReminders(admin, CRON.BATCH_SIZE);
    // On its own: a sweep that fails must not look like reminders that failed.
    const handOvers = await sweepHandOvers(admin, CRON.BATCH_SIZE).catch(error => {
      logger.error('hand-over sweep failed', { error }, 'CronTaskReminders');
      return null;
    });
    logger.warn('task reminders run', { ...result, handOvers }, 'CronTaskReminders');
    return apiSuccess({ ...result, handOvers });
  } catch (error) {
    logger.error('task reminders crashed', { error }, 'CronTaskReminders');
    return apiError('Task reminders run failed', 'INTERNAL_ERROR', 500);
  }
}
