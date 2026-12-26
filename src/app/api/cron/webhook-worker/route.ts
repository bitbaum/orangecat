/**
 * GET /api/cron/webhook-worker — thin cron wrapper.
 *
 * All delivery logic lives in src/services/webhooks/worker.ts (see its header
 * for the claim/sign/POST/retry contract). This route only: verifies the cron
 * secret, runs one batch, and shapes the HTTP response. The same minute also
 * starts paid plans that did not get through (src/services/plans/deliveries.ts).
 */

import { logger } from '@/utils/logger';
import { apiSuccess, apiError, apiUnauthorized } from '@/lib/api/standardResponse';
import { verifyCronSecret } from '@/lib/api/cronAuth';
import { runWebhookWorkerBatch, LOG_SOURCE } from '@/services/webhooks/worker';
import { runPlanDeliveries } from '@/services/plans/deliveries';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: Request) {
  if (!verifyCronSecret(request)) {
    return apiUnauthorized();
  }

  try {
    // Side by side, so a slow or failing webhook never holds back a paid plan.
    const [webhooks, plans] = await Promise.allSettled([
      runWebhookWorkerBatch(),
      runPlanDeliveries(),
    ]);
    for (const outcome of [webhooks, plans]) {
      if (outcome.status === 'rejected') {
        throw outcome.reason;
      }
    }
    return apiSuccess({
      ...(webhooks.status === 'fulfilled' ? webhooks.value : {}),
      plans: plans.status === 'fulfilled' ? plans.value : null,
    });
  } catch (error) {
    logger.error(
      'Webhook worker failed',
      { error: error instanceof Error ? error.message : error },
      LOG_SOURCE
    );
    return apiError('Internal error', 'INTERNAL_ERROR', 500);
  }
}
