/**
 * Fund Together Cron Route
 *
 * Schedule: systemd timer `orangecat-cron@together.timer` on bitbaum, hourly.
 *
 * Tells people how a round ended when its day has passed, and reminds once
 * those who are in and have not paid. Deterministic, no model call.
 */

import { createAdminClient } from '@/lib/supabase/admin';
import { runTogetherSweep } from '@/domain/together/notices';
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
    const result = await runTogetherSweep(createAdminClient());
    // warn, not info: production drops info, and a run that sent nothing
    // visible is exactly the one worth being able to find.
    if (result.told > 0 || result.reminded > 0) {
      logger.warn('fund together run', { ...result }, 'CronTogether');
    }
    return apiSuccess(result);
  } catch (error) {
    logger.error('fund together run crashed', { error }, 'CronTogether');
    return apiError('Fund together run failed', 'INTERNAL_ERROR', 500);
  }
}
