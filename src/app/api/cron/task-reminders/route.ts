/**
 * Task reminders cron route.
 *
 * Schedule: systemd timer `orangecat-cron@task-reminders.timer` on bitbaum,
 * every 5 minutes. Sends each reminder that fell due an in-app notification,
 * once (services/planner/reminders.ts). No model is called.
 */

import { createAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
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
    logger.warn('task reminders run', { ...result }, 'CronTaskReminders');
    return apiSuccess(result);
  } catch (error) {
    logger.error('task reminders crashed', { error }, 'CronTaskReminders');
    return apiError('Task reminders run failed', 'INTERNAL_ERROR', 500);
  }
}
