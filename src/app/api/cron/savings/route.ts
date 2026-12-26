/**
 * Savings Circles Cron Route
 *
 * Schedule: systemd timer `orangecat-cron@savings.timer` on bitbaum, hourly.
 *
 * Asks people to pay on the day of a turn, and once more when they are late.
 * Deterministic, no model call.
 */

import { createAdminClient } from '@/lib/supabase/admin';
import { runSavingsSweep } from '@/domain/savings/notices';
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
    const result = await runSavingsSweep(createAdminClient());
    // warn, not info: production drops info, and a run that sent nothing
    // visible is exactly the one worth being able to find.
    if (result.told > 0) {
      logger.warn('savings circles run', { ...result }, 'CronSavings');
    }
    return apiSuccess(result);
  } catch (error) {
    logger.error('savings circles run crashed', { error }, 'CronSavings');
    return apiError('Savings circles run failed', 'INTERNAL_ERROR', 500);
  }
}
