/**
 * Matching Money Cron Route
 *
 * Schedule: systemd timer `orangecat-cron@matching.timer` on bitbaum, hourly.
 *
 * Fixes each project's part once a promised sum has ended, and tells people once.
 * Deterministic, no model call.
 */

import { createAdminClient } from '@/lib/supabase/admin';
import { runMatchingSweep } from '@/domain/matching/service';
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
    const result = await runMatchingSweep(createAdminClient());
    // warn, not info: production drops info, and a run that sent nothing
    // visible is exactly the one worth being able to find.
    if (result.settled > 0) {
      logger.warn('matching money run', { ...result }, 'CronMatching');
    }
    return apiSuccess(result);
  } catch (error) {
    logger.error('matching money run crashed', { error }, 'CronMatching');
    return apiError('Matching money run failed', 'INTERNAL_ERROR', 500);
  }
}
