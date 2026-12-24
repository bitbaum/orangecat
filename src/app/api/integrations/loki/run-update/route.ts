/**
 * POST /api/integrations/loki/run-update
 *
 * Loki says how a run stands: working, needs_you, done, failed or stopped.
 * Signed on the shared rail (`x-loki-signature`) with an `issuedAt` no older
 * than five minutes. What it changes is services/loki/run-update.ts; a bot
 * that waited for the run takes its next turn after the answer. A repeated
 * post is answered the same way and changes nothing. A 5xx means "try again".
 */
import { after } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { apiError, apiRateLimited, apiSuccess } from '@/lib/api/standardResponse';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { receiveRunUpdate, runUpdateSchema } from '@/services/loki/run-update';
import { LOKI_SIGNATURE_HEADER, readSignedLokiBody } from '@/services/loki/signed-inbound';
import { advanceBot } from '@/services/planner/delegate';
import { logger } from '@/utils/logger';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function POST(request: Request) {
  const raw = await request.text();
  const signed = readSignedLokiBody(
    raw,
    request.headers.get(LOKI_SIGNATURE_HEADER),
    runUpdateSchema
  );
  if (!signed.ok) {
    return apiError(signed.error, 'LOKI_RAIL_REFUSED', signed.status);
  }
  const limit = await rateLimitWriteAsync(`loki-run:${signed.data.actorId}`);
  if (!limit.success) {
    return apiRateLimited('Too many run updates at once.', retryAfterSeconds(limit));
  }
  const admin = createAdminClient() as unknown as AnySupabaseClient;
  try {
    const result = await receiveRunUpdate(admin, signed.data);
    if (!result.ok) {
      return apiError('Nobody here has this actor.', 'UNKNOWN_ACTOR', 404);
    }
    const { userId, bots } = result;
    if (bots.length) {
      after(async () => {
        for (const bot of bots) {
          await advanceBot(admin, userId, bot).catch(error =>
            logger.error('bot did not go on after a Loki run', { bot, error }, 'LokiRunUpdate')
          );
        }
      });
    }
    return apiSuccess({ received: true, duplicate: result.duplicate });
  } catch (error) {
    logger.error('A Loki run update could not be stored', { error }, 'LokiRunUpdate');
    return apiError('The run update was not stored. Send it again.');
  }
}
