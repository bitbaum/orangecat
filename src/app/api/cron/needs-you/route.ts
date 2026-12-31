/**
 * Needs-you cron route
 *
 * Schedule: systemd timer `orangecat-cron@needs-you.timer` on bitbaum, every
 * ten minutes.
 *
 * Tells a person, once, that somebody waits for them: a payer who says they
 * paid, a buyer who wrote, a paid order not sent, a booking request; and
 * reminds them before an event or a booking. Read from stored rows, no model
 * call. Each step of each item is recorded before it is sent, so it is never
 * sent twice, and only what began to wait after telling was switched on is
 * told at all (src/domain/needs-you/tell.ts).
 */

import { createAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { runNeedsYouTelling } from '@/domain/needs-you/tell';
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
    const result = await runNeedsYouTelling(createAdminClient() as unknown as AnySupabaseClient);
    // warn, not info: production drops info, and a run that told somebody (or
    // could not) is the one worth being able to find.
    if (result.steps > 0 || result.deferred > 0 || result.note) {
      logger.warn('needs-you telling run', { ...result }, 'CronNeedsYou');
    }
    return apiSuccess(result);
  } catch (error) {
    logger.error('needs-you telling run crashed', { error }, 'CronNeedsYou');
    return apiError('Needs-you telling run failed', 'INTERNAL_ERROR', 500);
  }
}
